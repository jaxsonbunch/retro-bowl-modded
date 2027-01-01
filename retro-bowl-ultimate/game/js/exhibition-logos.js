/*
 * Exhibition setup layout. The two team logos are drawn by the same code as
 * the coach mode matchup screen, in the same top corners, so the side buttons
 * sit underneath them.
 */
(function (root) {
  'use strict';
  const room = (root?.JSON_game?.GMRooms || []).find(r => r && r.pName === 'rm_exhibition');
  if (!room) return;
  // Room units (480x270). Rows: HUMAN/CPU, CHANGE TEAM, ROSTER.
  const rows = {100797: 98, 100798: 98, 100793: 121, 100794: 121, 100803: 144, 100804: 144};
  (room.pInstances || []).forEach(item => {
    if (rows[item.id] != null) { item.y = rows[item.id]; item.scaleY = .68; }
    if (item.id === 100793 || item.id === 100794) {
      // Two lines don't fit the shorter button.
      const native = item.pPreCreateCode;
      item.pPreCreateCode = function (inst) {
        const result = typeof native === 'function' ? native.apply(this, arguments) : undefined;
        inst.gmltext = 'TEAM';
        return result;
      };
    }
    // The P1 / P2 captions sat where the logos now are.
    if (item.id === 100800 || item.id === 100801) item.y = -100;
  });
})(typeof window !== 'undefined' ? window : null);
