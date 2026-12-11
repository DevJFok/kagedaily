/* Entendre private rooms — mounts the shared PrivateRooms module against EntendreGame. */
(function (root) {
  'use strict';
  if (typeof document === 'undefined' || !root.PrivateRooms) return;

  root.PrivateRooms.mount({
    gameId: 'entendre',
    apiName: 'EntendreRooms',
    nickKey: 'entendre_nick',
    roundMs: root.RoomLogic ? root.RoomLogic.ROUND_MS : 120000,
    enablePlayerList: true,
    gameDate: function () {
      return root.EntendreGame.localDateString(new Date());
    },
    getPuzzle: function () {
      return root.EntendreReady.then(function () {
        return root.EntendreGame.todayPuzzle();
      });
    },
    startRound: function (code, puzzle, deadline) {
      root.EntendreGame.startRoom(code, puzzle.a, puzzle.b, deadline);
    },
    hideOverlays: function () {
      if (document.getElementById('end')) document.getElementById('end').hidden = true;
      if (document.getElementById('start')) document.getElementById('start').hidden = true;
    },
    onCloseToStart: function () {
      if (document.getElementById('start')) document.getElementById('start').hidden = false;
    },
    onFinishedLocal: function (total, detail, roundInfo) {
      var ul = document.getElementById('roomBreakdown');
      if (ul) {
        ul.innerHTML = '';
        if (detail && detail.b && root.Scoring && root.Scoring.breakdownRows) {
          root.Scoring.breakdownRows(detail.b).forEach(function (r) {
            var li = document.createElement('li');
            var a = document.createElement('span'); a.textContent = r[0];
            var v = document.createElement('strong'); v.textContent = r[1];
            li.appendChild(a); li.appendChild(v); ul.appendChild(li);
          });
        }
      }
      if (roundInfo && roundInfo.puzzle && root.scoreStats && root.EntendreGame && root.EntendreGame.drawCurve) {
        var ri = roundInfo;
        var a = ri.puzzle.a, b = ri.puzzle.b;
        root.scoreStats(ri.date, a, b, total).then(function (s) {
          root.EntendreGame.drawCurve(s, total, {
            svg: document.getElementById('roomCurve'),
            beat: document.getElementById('roomBeat'),
            box: document.getElementById('roomCurveBox')
          });
        });
      }
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);
