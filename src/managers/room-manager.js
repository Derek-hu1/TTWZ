class RoomManager {
  constructor({ onlineRooms, localService, nickname }) {
    this.onlineRooms = onlineRooms;
    this.localService = localService;
    this.nickname = nickname;
  }

  get onlineEnabled() {
    return this.onlineRooms.enabled;
  }

  async create(mapId, battleMode, matchFormat) {
    if (this.onlineEnabled) {
      return Object.assign(
        { online: true },
        await this.onlineRooms.createRoom(this.nickname, mapId, battleMode, matchFormat)
      );
    }
    return {
      online: false,
      room: this.localService.createRoom(this.nickname, mapId, battleMode, matchFormat)
    };
  }

  async join(roomId) {
    if (this.onlineEnabled) return Object.assign({ online: true }, await this.onlineRooms.joinRoom(roomId, this.nickname));
    return { online: false, room: this.localService.joinRoom(roomId, this.nickname) };
  }

  async quickMatch(mapId) {
    if (!this.onlineEnabled) return null;
    return this.onlineRooms.quickMatch(this.nickname, mapId);
  }

  ready() {
    if (!this.onlineEnabled) return Promise.resolve(null);
    return this.onlineRooms.ready();
  }

  nextGame() {
    if (!this.onlineEnabled) return Promise.resolve(null);
    return this.onlineRooms.nextGame();
  }

  poll() {
    if (!this.onlineEnabled) return Promise.resolve(null);
    return this.onlineRooms.getRoom();
  }

  shoot(input) {
    if (!this.onlineEnabled) return Promise.resolve(null);
    return this.onlineRooms.shoot(input);
  }

  move(delta, duringFlight) {
    if (!this.onlineEnabled) return Promise.resolve(null);
    return this.onlineRooms.move(delta, duringFlight);
  }

  leave() {
    if (!this.onlineEnabled) return Promise.resolve({ ok: true });
    return this.onlineRooms.leave();
  }
}

module.exports = { RoomManager };
