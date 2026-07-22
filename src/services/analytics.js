class AnalyticsService {
  constructor(platform) {
    this.platform = platform;
    this.events = platform.getStorage('dandanWangzheAnalytics', []);
  }

  track(name, payload) {
    const event = {
      name,
      payload: payload || {},
      timestamp: Date.now()
    };
    this.events.push(event);
    if (this.events.length > 200) this.events.splice(0, this.events.length - 200);
    this.platform.setStorage('dandanWangzheAnalytics', this.events);
    if (typeof wx !== 'undefined' && typeof wx.reportEvent === 'function') {
      try {
        wx.reportEvent(name, event.payload);
      } catch (error) {
        // Local analytics remains available if an event is not configured in WeChat.
      }
    }
    return event;
  }

  count(name) {
    return this.events.filter((event) => event.name === name).length;
  }
}

module.exports = { AnalyticsService };
