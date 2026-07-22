const { ROOM_SERVER_URL } = require('../config');

class OnlineRoomService {
  constructor(platform) {
    this.platform = platform;
    this.baseUrl = (
      (typeof globalThis !== 'undefined' && globalThis.DANDAN_WANGZHE_SERVER_URL) ||
      ROOM_SERVER_URL ||
      ''
    ).replace(/\/+$/, '');
    this.session = platform.getStorage('dandanWangzheOnlineSession', null);
  }

  get enabled() {
    if (this.platform.isWechat) return /^https:\/\//.test(this.baseUrl);
    return /^https?:\/\//.test(this.baseUrl);
  }

  get configurationIssue() {
    if (!this.baseUrl) return 'missing_server_url';
    if (this.platform.isWechat && !/^https:\/\//.test(this.baseUrl)) return 'https_required';
    if (!/^https?:\/\//.test(this.baseUrl)) return 'invalid_server_url';
    return null;
  }

  async request(path, options) {
    if (!this.enabled) {
      const messages = {
        missing_server_url: '好友房服务尚未配置',
        https_required: '微信好友房必须使用 HTTPS 服务地址',
        invalid_server_url: '好友房服务地址格式无效'
      };
      throw new Error(messages[this.configurationIssue] || '好友房服务不可用');
    }
    const config = options || {};
    const headers = Object.assign({ 'Content-Type': 'application/json' }, config.headers || {});
    if (this.session && this.session.token) headers.Authorization = `Bearer ${this.session.token}`;
    const timeout = config.timeout || 8000;
    if (typeof wx !== 'undefined' && typeof wx.request === 'function') {
      return new Promise((resolve, reject) => {
        const task = wx.request({
          url: `${this.baseUrl}${path}`,
          method: config.method || 'GET',
          header: headers,
          data: config.body || undefined,
          timeout: timeout,
          success: (response) => {
            if (response.statusCode >= 200 && response.statusCode < 300) resolve(response.data);
            else reject(this.toError(response.data, response.statusCode));
          },
          fail: (err) => {
            const msg = (err && err.errMsg) || '';
            if (msg.includes('timeout')) {
              reject(this.toError({ message: '请求超时，请检查网络后重试' }, 408));
            } else {
              reject(new Error(msg || '网络请求失败'));
            }
          }
        });
        if (task && typeof task.abort === 'function') {
          setTimeout(() => {
            try { task.abort(); } catch (e) { /* already completed */ }
          }, timeout + 500);
        }
      });
    }
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeout) : null;
    try {
      const response = await fetch(`${this.baseUrl}${path}`, {
        method: config.method || 'GET',
        headers,
        body: config.body ? JSON.stringify(config.body) : undefined,
        signal: controller ? controller.signal : undefined
      });
      const data = await response.json();
      if (!response.ok) throw this.toError(data, response.status);
      return data;
    } catch (error) {
      if (error && error.name === 'AbortError') {
        throw this.toError({ message: '请求超时，请检查网络后重试' }, 408);
      }
      throw error;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  toError(data, status) {
    const error = new Error((data && data.message) || `网络请求失败 (${status})`);
    error.code = data && data.error;
    error.status = status;
    return error;
  }

  saveSession(session) {
    this.session = session;
    this.platform.setStorage('dandanWangzheOnlineSession', session);
  }

  async createRoom(name, mapId, battleMode, matchFormat) {
    const result = await this.request('/api/rooms', {
      method: 'POST',
      body: { name, mapId, battleMode, matchFormat }
    });
    this.saveSession(result.session);
    return result;
  }

  async quickMatch(name, mapId) {
    const result = await this.request('/api/match', { method: 'POST', body: { name, mapId } });
    this.saveSession(result.session);
    return result;
  }

  async joinRoom(roomId, name) {
    if (this.session && this.session.roomId === roomId) {
      try {
        return await this.reconnect(roomId);
      } catch (error) {
        if (error && (error.status === 404 || error.code === 'ROOM_NOT_FOUND' || error.code === 'SESSION_EXPIRED')) {
          this.session = null;
        } else {
          throw error;
        }
      }
    }
    const result = await this.request(`/api/rooms/${roomId}/join`, { method: 'POST', body: { name } });
    this.saveSession(result.session);
    return result;
  }

  async reconnect(roomId) {
    const result = await this.request(`/api/rooms/${roomId}/reconnect`, { method: 'POST' });
    this.saveSession(result.session);
    return result;
  }

  async ready() {
    return this.request(`/api/rooms/${this.session.roomId}/ready`, { method: 'POST' });
  }

  async nextGame() {
    return this.request(`/api/rooms/${this.session.roomId}/next`, { method: 'POST' });
  }

  async getRoom() {
    return this.request(`/api/rooms/${this.session.roomId}`);
  }

  async shoot(input) {
    return this.request(`/api/rooms/${this.session.roomId}/shot`, { method: 'POST', body: input });
  }

  async move(delta, duringFlight) {
    return this.request(`/api/rooms/${this.session.roomId}/move`, {
      method: 'POST',
      body: { delta, duringFlight: Boolean(duringFlight) }
    });
  }

  async leave() {
    if (!this.session) return { ok: true };
    const result = await this.request(`/api/rooms/${this.session.roomId}/leave`, { method: 'POST' });
    this.session = null;
    this.platform.setStorage('dandanWangzheOnlineSession', null);
    return result;
  }
}

module.exports = { OnlineRoomService };
