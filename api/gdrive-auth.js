// Đăng nhập Google Drive một lần (OAuth authorization code + refresh token).
// Cần biến môi trường GOOGLE_CLIENT_SECRET. Refresh token được mã hóa và lưu
// trong cookie HttpOnly của chính trình duyệt đó, không lưu vào cơ sở dữ liệu.
import crypto from 'node:crypto';

const CLIENT_ID = '214662773459-nepa84k1u7uhp1j08p250f9v42q0mbk6.apps.googleusercontent.com';
const SCOPES = 'https://www.googleapis.com/auth/drive https://www.googleapis.com/auth/drive.file';
const COOKIE = 'gdrive_rt';
const STATE_COOKIE = 'gdrive_state';
const PATH = '/api/gdrive-auth';

const key = () => crypto.createHash('sha256').update('gdrive-cookie:' + process.env.GOOGLE_CLIENT_SECRET).digest();

function seal(text) {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
    const body = Buffer.concat([c.update(text, 'utf8'), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64url');
}
function unseal(value) {
    try {
        const raw = Buffer.from(value, 'base64url');
        const d = crypto.createDecipheriv('aes-256-gcm', key(), raw.subarray(0, 12));
        d.setAuthTag(raw.subarray(12, 28));
        return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8');
    } catch (e) { return null; }
}

function readCookie(req, name) {
    const hit = String(req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith(name + '='));
    return hit ? hit.slice(name.length + 1) : null;
}
function cookie(req, name, value, maxAge) {
    const local = /^(localhost|127\.0\.0\.1)(:|$)/.test(req.headers.host || '');
    return `${name}=${value}; Path=${PATH}; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${local ? '' : '; Secure'}`;
}
function redirectUri(req) {
    const local = /^(localhost|127\.0\.0\.1)(:|$)/.test(req.headers.host || '');
    return `${local ? 'http' : 'https'}://${req.headers.host}${PATH}`;
}
async function googleToken(params) {
    const r = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, ...params })
    });
    return { ok: r.ok, body: await r.json() };
}
function redirect(res, location, cookies) {
    if (cookies) res.setHeader('Set-Cookie', cookies);
    res.setHeader('Location', location);
    res.statusCode = 302;
    res.end();
}

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    const configured = !!process.env.GOOGLE_CLIENT_SECRET;
    const url = new URL(req.url, 'http://x');
    const action = url.searchParams.get('action');

    try {
        if (req.method === 'GET' && action === 'status') return res.status(200).json({ configured });
        if (!configured) return res.status(501).json({ error: 'not_configured' });

        if (req.method === 'GET' && action === 'start') {
            const state = crypto.randomBytes(16).toString('hex');
            const q = new URLSearchParams({
                client_id: CLIENT_ID, redirect_uri: redirectUri(req), response_type: 'code',
                scope: SCOPES, access_type: 'offline', prompt: 'consent', state
            });
            return redirect(res, 'https://accounts.google.com/o/oauth2/v2/auth?' + q, [cookie(req, STATE_COOKIE, state, 600)]);
        }

        if (req.method === 'GET') { // Google chuyển hướng về
            const code = url.searchParams.get('code');
            const state = url.searchParams.get('state');
            if (!code || !state || state !== readCookie(req, STATE_COOKIE)) return redirect(res, '/?gdrive=error');
            const { ok, body } = await googleToken({ code, grant_type: 'authorization_code', redirect_uri: redirectUri(req) });
            if (!ok || !body.refresh_token) return redirect(res, '/?gdrive=error');
            return redirect(res, '/?gdrive=ok', [
                cookie(req, COOKIE, seal(body.refresh_token), 400 * 86400),
                cookie(req, STATE_COOKIE, '', 0)
            ]);
        }

        // Chỉ trang của chính ứng dụng gửi được header này (chặn yêu cầu từ trang khác)
        if (req.method !== 'POST' || req.headers['x-requested-with'] !== 'edit-truyen') {
            return res.status(405).json({ error: 'method_not_allowed' });
        }
        const sealed = readCookie(req, COOKIE);
        const refreshToken = sealed && unseal(sealed);

        if (action === 'logout') {
            if (refreshToken) {
                await fetch('https://oauth2.googleapis.com/revoke', {
                    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                    body: new URLSearchParams({ token: refreshToken })
                }).catch(() => {});
            }
            res.setHeader('Set-Cookie', [cookie(req, COOKIE, '', 0)]);
            return res.status(200).json({ ok: true });
        }

        if (!refreshToken) return res.status(401).json({ error: 'login_required' });
        const { ok, body } = await googleToken({ refresh_token: refreshToken, grant_type: 'refresh_token' });
        if (!ok) {
            if (body.error !== 'invalid_grant') return res.status(502).json({ error: 'google_error' });
            res.setHeader('Set-Cookie', [cookie(req, COOKIE, '', 0)]);
            return res.status(401).json({ error: 'login_required' });
        }
        // Gia hạn cookie mỗi lần dùng
        res.setHeader('Set-Cookie', [cookie(req, COOKIE, seal(refreshToken), 400 * 86400)]);
        return res.status(200).json({ access_token: body.access_token, expires_in: body.expires_in });
    } catch (e) {
        console.error('Lỗi gdrive-auth:', e.message);
        return res.status(500).json({ error: 'server_error' });
    }
}
