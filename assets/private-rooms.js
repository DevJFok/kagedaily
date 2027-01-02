/* Shared private rooms (browser). 2–10 friends play one daily puzzle together via Firebase Realtime Database.
 * Each game mounts with PrivateRooms.mount({ gameId, getPuzzle, startRound, ... }).
 * Pure timing/capacity rules live in rooms-logic.js (RoomLogic). */
(function (root) {
  'use strict';
  if (typeof document === 'undefined') return;

  var MESSAGES = {
    'no-room': 'No room has that number.',
    started: 'That game has already started.',
    expired: 'That room has closed.',
    full: 'That room is full (10 players).',
    'wrong-game': 'That room is for a different game.'
  };

  function $(id) { return document.getElementById(id); }

  function mount(opts) {
    if (!opts || !opts.gameId) throw new Error('PrivateRooms.mount needs gameId');
    var L = root.RoomLogic;
    if (!L) throw new Error('RoomLogic is required');

    var gameId = opts.gameId;
    var nickKey = opts.nickKey || (gameId + '_nick');
    var roundMs = typeof opts.roundMs === 'number' ? opts.roundMs : L.ROUND_MS;
    var untimed = !!opts.untimed;
    var apiName = opts.apiName || 'PrivateRoomsApi';

    var db = null, uid = null, offset = 0, connecting = null;
    var code = null, isHost = false, roomRef = null, scheduled = false, lastRoom = null;
    var lobbyTick = null, resultsTick = null, busy = false, myDone = false;
    var myDetail = null, viewUid = null, roundInfo = null, myName = '';
    var formMode = 'create';
    var playedRound = false; // a room round replaced the board, so leaving should start the page fresh

    function cfg() { return root.ENTENDRE_FIREBASE || {}; }
    function enabled() {
      var c = cfg();
      return !!(c.apiKey && c.databaseURL && root.firebase && root.firebase.database);
    }
    function serverNow() { return Date.now() + offset; }
    function stamp() { return root.firebase.database.ServerValue.TIMESTAMP; }

    function connect() {
      if (connecting) return connecting;
      connecting = new Promise(function (resolve, reject) {
        if (!enabled()) { reject(new Error('Private rooms are not set up yet.')); return; }
        if (root.EntendreAccount) root.EntendreAccount.init();
        db = root.firebase.database();
        db.ref('.info/serverTimeOffset').on('value', function (s) { offset = s.val() || 0; });
        var ready = root.EntendreAccount && root.EntendreAccount.ready
          ? root.EntendreAccount.ready()
          : Promise.resolve(null);
        ready.then(function (user) {
          return user || root.firebase.auth().signInAnonymously().then(function (c) { return c.user; });
        }).then(function (user) { uid = user.uid; resolve(); }, reject);
      });
      return connecting;
    }

    function showOnly(id) {
      ['roomChoice', 'roomForm', 'lobby', 'roomResults'].forEach(function (x) {
        var el = $(x);
        if (el) el.hidden = x !== id;
      });
    }

    function hideGameOverlays() {
      if (typeof opts.hideOverlays === 'function') opts.hideOverlays();
      else {
        if ($('end')) $('end').hidden = true;
        if ($('start')) $('start').hidden = true;
      }
    }

    function closeToStart() {
      showOnly(null);
      if (typeof opts.onCloseToStart === 'function') opts.onCloseToStart(playedRound);
      else if ($('start')) $('start').hidden = false;
    }

    function setErr(msg) {
      var el = $('roomFormErr');
      if (el) el.textContent = msg || '';
    }
    function setBusy(on) {
      busy = on;
      if ($('roomFormGo')) $('roomFormGo').disabled = on;
    }

    function reserveCode(date, tries) {
      var c = L.randomRoomCode();
      if (c === L.EXCLUDED_CODE || tries <= 0) {
        return Promise.reject(new Error('No room number free right now. Try again.'));
      }
      return db.ref('roomCodes/' + date + '/' + c).transaction(function (cur) {
        return cur === null ? true : undefined;
      }).then(function (tx) {
        return tx.committed ? c : reserveCode(date, tries - 1);
      });
    }

    function createRoom(name) {
      name = myName = String(name).slice(0, 16);
      var date = typeof opts.gameDate === 'function'
        ? opts.gameDate()
        : (root.EntendreGame && root.EntendreGame.localDateString
          ? root.EntendreGame.localDateString(new Date())
          : null);
      if (!date && root.StaircaseDaily && root.StaircaseDaily.gameDate) {
        date = root.StaircaseDaily.gameDate(new Date());
      }
      if (!date) {
        // America/New_York calendar day fallback (same as most daily helpers).
        try {
          date = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit'
          }).format(new Date());
        } catch (e) {
          var d = new Date();
          var m = d.getMonth() + 1, day = d.getDate();
          date = d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
        }
      }
      return connect().then(function () {
        return Promise.resolve(opts.getPuzzle());
      }).then(function (puzzle) {
        if (!puzzle) throw new Error('Today’s puzzle is not ready yet.');
        return reserveCode(date, 20).then(function (c) {
          code = c; isHost = true; roomRef = db.ref('rooms/' + c);
          var players = {}; players[uid] = { name: name, joinedAt: stamp() };
          var payload = {
            game: gameId,
            date: date,
            hostId: uid,
            status: 'waiting',
            puzzle: puzzle,
            createdAt: stamp(),
            players: players,
            roundMs: roundMs,
            untimed: untimed
          };
          // Entendre legacy fields so older clients (if any) still read the pair.
          if (gameId === 'entendre' && puzzle && puzzle.a && puzzle.b) {
            payload.puzzleA = puzzle.a;
            payload.puzzleB = puzzle.b;
          }
          return roomRef.set(payload).then(function () {
            roomRef.onDisconnect().remove();
            roomRef.child('players/' + uid).onDisconnect().remove();
          });
        });
      });
    }

    function joinRoom(c, name) {
      name = myName = String(name).slice(0, 16);
      return connect().then(function () {
        var ref = db.ref('rooms/' + c);
        return ref.once('value').then(function (s) {
          var reason = L.canJoin(s.val(), uid, serverNow(), gameId);
          if (reason) throw new Error(MESSAGES[reason] || reason);
          code = c; isHost = false; roomRef = ref;
          return ref.child('players/' + uid).set({ name: name, joinedAt: stamp() });
        }).then(function () {
          ref.child('players/' + uid).onDisconnect().remove();
        });
      });
    }

    // A link that opens the Join form with the room number filled in.
    function shareInvite() {
      if (!code) return;
      var link = root.location.origin + root.location.pathname + '?room=' + code;
      var note = $('lobbyShareNote');
      var say = function (text) { if (note) note.textContent = text; };
      if (root.navigator && navigator.share) {
        navigator.share({ text: 'Play with me on Kage Daily: ' + link }).catch(function () {});
      } else if (root.navigator && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(link).then(function () { say('Invite link copied.'); }, function () { say(link); });
      } else {
        say(link);
      }
    }

    function openInvite() {
      var match = /[?&]room=(\d{5})(?:&|$)/.exec(root.location.search || '');
      if (!match || !$('roomForm')) return;
      // Drop the number from the address, so a reload doesn't ask to join again.
      if (root.history && root.history.replaceState) root.history.replaceState(null, '', root.location.pathname);
      hideGameOverlays();
      openForm('join');
      if ($('roomCodeInput')) $('roomCodeInput').value = match[1];
    }

    function openLobby() {
      scheduled = false; lastRoom = null; myDone = false;
      showLobby();
      roomRef.on('value', onRoomChange);
    }

    function showLobby() {
      hideGameOverlays();
      if ($('lobbyCode')) $('lobbyCode').textContent = code;
      if ($('lobbyStart')) $('lobbyStart').hidden = !isHost;
      if ($('lobbyShareNote')) {
        $('lobbyShareNote').textContent = 'Share this room number with friends.';
      }
      showOnly('lobby');
      clearInterval(lobbyTick);
      lobbyTick = setInterval(updateLobbyStatus, 1000);
    }

    function renderPlayers(players, hostId) {
      var ul = $('lobbyPlayers');
      if (!ul) return;
      ul.innerHTML = '';
      Object.keys(players || {}).forEach(function (id) {
        var li = document.createElement('li');
        li.textContent = shownName(players[id].name) + (id === hostId ? ' (host)' : '') + (id === uid ? ' (you)' : '');
        addFriendButton(li, id);
        ul.appendChild(li);
      });
    }

    // Friends: asked for here, accepted by the other player. Their own request shows on the results screen.
    var asked = {};
    function friendsApi(body) {
      var user = root.firebase && root.firebase.auth().currentUser;
      if (!user) return Promise.reject(new Error('no account'));
      return user.getIdToken().then(function (token) {
        var o = { headers: { Authorization: 'Bearer ' + token } };
        if (body) { o.method = 'POST'; o.body = JSON.stringify(body); }
        return root.fetch('/api/friends', o).then(function (r) { if (!r.ok) throw new Error('friends ' + r.status); return r.json(); });
      });
    }
    function addFriendButton(li, id) {
      if (id === uid) return;
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'room-friend-btn';
      b.textContent = asked[id] || 'Add friend';
      b.disabled = !!asked[id];
      b.addEventListener('click', function () {
        asked[id] = 'Asked';
        b.textContent = 'Asked'; b.disabled = true;
        friendsApi({ action: 'request', room: code, to: id }).then(function (out) {
          if (out.status === 'friends') { asked[id] = 'Friends \u2713'; b.textContent = asked[id]; }
        }, function () { delete asked[id]; b.textContent = 'Try again'; b.disabled = false; });
      });
      li.appendChild(b);
    }
    var promptAt = 0, askTick = null;
    // A request can arrive while the other player is already reading the results, so keep looking for a few minutes.
    function watchRequests() {
      if (askTick) return;
      var left = 20;
      askTick = setInterval(function () {
        var host = $('roomResults');
        if (!host || !lastRoom || !left--) { clearInterval(askTick); askTick = null; return; }
        if (!host.hidden) friendPrompt();
      }, 9000);
    }
    function friendPrompt() {
      var host = $('roomResults');
      if (!host || Date.now() - promptAt < 8000) return;
      promptAt = Date.now();
      friendsApi().then(function (out) {
        var old = host.querySelector('.room-friend-ask');
        if (old) old.remove();
        // Only someone in this room: requests from elsewhere wait on the homepage.
        var from = (out.requests || []).filter(function (r) { return lastRoom && lastRoom.players && lastRoom.players[r.id]; })[0];
        if (!from) return;
        var box = document.createElement('div');
        box.className = 'room-friend-ask';
        var text = document.createElement('p');
        text.textContent = from.name + ' wants to add you as a friend';
        box.appendChild(text);
        [['decline', 'Decline', 'btn'], ['accept', 'Accept', 'btn primary']].forEach(function (c) {
          var b = document.createElement('button');
          b.type = 'button'; b.className = c[2]; b.textContent = c[1];
          b.addEventListener('click', function () {
            box.remove();
            if (c[0] === 'accept') asked[from.id] = 'Friends \u2713';
            friendsApi({ action: c[0], from: from.id }).then(renderResults, function () { promptAt = 0; });
          });
          box.appendChild(b);
        });
        host.insertBefore(box, host.firstChild);
      }, function () { /* no prompt */ });
    }

    function updateLobbyStatus() {
      if (!lastRoom || lastRoom.status !== 'waiting') return;
      var n = L.playerCount(readyPlayers(lastRoom.players));
      var left = Math.max(0, Math.ceil((lastRoom.createdAt + L.LOBBY_MS - serverNow()) / 1000));
      var text = n < L.MIN_PLAYERS
        ? 'Waiting for at least ' + L.MIN_PLAYERS + ' players.'
        : (isHost ? 'Ready when you are.' : 'Waiting for the host to start.');
      if ($('lobbyStatus')) $('lobbyStatus').textContent = text + ' Room closes in ' + Math.floor(left / 60) + ':' + ('0' + (left % 60)).slice(-2) + '.';
      if ($('lobbyStart')) $('lobbyStart').disabled = !L.canStart(readyPlayers(lastRoom.players), lastRoom.status);
      if (isHost && left <= 0) expireLobby();
    }

    function expireLobby() {
      if (!roomRef) return;
      roomRef.transaction(function (cur) {
        if (cur && cur.status === 'waiting' && L.lobbyExpired(cur.createdAt, serverNow())) return null;
        return undefined;
      });
    }

    // After "Play again", a player is back once their last score is cleared.
    function readyPlayers(players) {
      var out = {};
      Object.keys(players || {}).forEach(function (id) { if (typeof players[id].score !== 'number') out[id] = players[id]; });
      return out;
    }

    function start() {
      if (!roomRef || !isHost) return;
      if (!lastRoom || !L.canStart(readyPlayers(lastRoom.players), lastRoom.status)) return;
      var ref = roomRef;
      // Anyone still holding a score from the last game has left.
      Object.keys(lastRoom.players || {}).forEach(function (id) {
        if (typeof lastRoom.players[id].score === 'number') ref.child('players/' + id).remove().catch(function () {});
      });
      // Only these two fields: the database rules don't let the host rewrite the players.
      ref.update({ status: 'playing', startAt: serverNow() + L.START_DELAY_MS }).then(function () {
        ref.onDisconnect().cancel();
      }, function () {});
    }

    function onRoomChange(snap) {
      var data = snap.val();
      lastRoom = data;
      if (!data) { kicked(); return; }
      if (data.status === 'waiting') {
        if (scheduled) backToLobby(data);
        renderPlayers(readyPlayers(data.players), data.hostId);
        updateLobbyStatus();
        return;
      }
      if (data.status === 'playing' && data.startAt && !scheduled) scheduleRound(data);
      if (myDone) renderResults();
    }

    // The host asked for another game: everyone returns to the lobby and clears their last score.
    function backToLobby(data) {
      var mine = (data.players && data.players[uid]) || {};
      scheduled = false; myDone = false; myDetail = null; viewUid = null; roundInfo = null;
      clearInterval(resultsTick);
      roomRef.child('players/' + uid).set({ name: mine.name || myName || 'player', joinedAt: stamp() }).catch(function () {});
      if (isHost) roomRef.onDisconnect().remove();
      showLobby();
    }

    function playAgain() {
      if (!roomRef || !isHost) return;
      var ref = roomRef;
      Promise.resolve(opts.getPuzzle()).then(function (puzzle) {
        return ref.update({ status: 'waiting', puzzle: puzzle, createdAt: stamp() });
      }).catch(function () {
        if ($('roomWait')) $('roomWait').textContent = 'Couldn’t start a new game. Try again.';
      });
    }

    function scheduleRound(data) {
      scheduled = true;
      clearInterval(lobbyTick);
      var localStart = data.startAt - offset;
      var length = typeof data.roundMs === 'number' ? data.roundMs : roundMs;
      var deadline = untimed || data.untimed ? null : (data.startAt + length - offset);
      var roundCode = code;
      var puzzle = data.puzzle || null;
      if (!puzzle && data.puzzleA && data.puzzleB) puzzle = { a: data.puzzleA, b: data.puzzleB };
      roundInfo = { date: data.date, puzzle: puzzle };
      if ($('lobbyStatus')) $('lobbyStatus').textContent = 'Starting…';
      var wait = Math.max(0, localStart - Date.now());
      setTimeout(function () {
        if (code !== roundCode) return;
        showOnly(null);
        playedRound = true;
        opts.startRound(roundCode, puzzle, deadline);
      }, wait);
    }

    function finished(total, detail) {
      if (!roomRef) return;
      myDone = true;
      myDetail = detail || {};
      var mine = (lastRoom && lastRoom.players && lastRoom.players[uid]) || {};
      var update = {
        // The name goes again in case a dropped connection removed this player from the room.
        name: mine.name || myName || 'player',
        joinedAt: mine.joinedAt || stamp(),
        score: total,
        finishedAt: stamp()
      };
      if (myDetail.b) update.breakdown = myDetail.b;
      if (myDetail.words && myDetail.words.length) update.words = myDetail.words;
      roomRef.child('players/' + uid).update(update).catch(function () {});

      if (typeof opts.onFinishedLocal === 'function') {
        opts.onFinishedLocal(total, myDetail, roundInfo);
      }

      hideGameOverlays();
      renderResults();
      clearInterval(resultsTick);
      resultsTick = setInterval(renderResults, 1000);
    }

    function fillRows(ul, rows) {
      if (!ul || !rows) return;
      rows.forEach(function (r) {
        var li = document.createElement('li');
        var a = document.createElement('span'); a.textContent = r[0];
        var v = document.createElement('strong'); v.textContent = r[1];
        li.appendChild(a); li.appendChild(v); ul.appendChild(li);
      });
    }

    function roomRoundMs() {
      if (lastRoom && typeof lastRoom.roundMs === 'number') return lastRoom.roundMs;
      return roundMs;
    }

    function renderResults() {
      if (!lastRoom || !lastRoom.startAt) return;
      var players = lastRoom.players || {};
      var ready = L.resultsReady(players, lastRoom.startAt, serverNow(), roomRoundMs());
      if (!ready) viewUid = null;
      showOnly('roomResults');
      var timeUp = serverNow() >= lastRoom.startAt + roomRoundMs() + L.RESULT_GRACE_MS;
      var list = L.rankPlayers(players, timeUp);
      // Winner or winners get the crown, everyone else the clown, once all the scores are in.
      var best = list.length && list[0].score !== null ? list[0].score : null;
      var ol = $('roomRank');
      if (ol) {
        ol.innerHTML = '';
        list.forEach(function (p) {
          var li = document.createElement('li');
          var text = document.createElement('span');
          var face = ready && best !== null ? (p.score === best ? '👑 ' : '🤡 ') : '';
          text.textContent = face + shownName(p.name) + (p.uid === uid ? ' (you)' : '') + ' — ' + (p.score === null ? 'no score' : p.score);
          li.appendChild(text);
          if (ready) addFriendButton(li, p.uid);
          if (ready && p.score !== null && opts.enablePlayerList) {
            var btn = document.createElement('button');
            btn.type = 'button'; btn.className = 'room-list-btn'; btn.textContent = 'List';
            btn.setAttribute('data-uid', p.uid);
            li.appendChild(btn);
          }
          ol.appendChild(li);
        });
      }
      var missing = list.filter(function (p) { return p.score === null; }).length;
      if ($('roomWait')) {
        $('roomWait').textContent = ready
          ? 'Round over'
          : 'Waiting for ' + missing + (missing === 1 ? ' player' : ' players') + '…';
      }
      var again = $('roomAgain');
      if (again) {
        again.hidden = !ready;
        again.disabled = !isHost;
        again.textContent = isHost ? 'Play again' : 'Waiting for the host to play again';
      }
      if ($('roomMine')) $('roomMine').hidden = !myDetail || !opts.enablePlayerList;
      var viewing = !!(viewUid && ready && players[viewUid] && opts.enablePlayerList);
      if ($('roomMain')) $('roomMain').hidden = viewing;
      if ($('roomList')) $('roomList').hidden = !viewing;
      if (ready) { clearInterval(resultsTick); friendPrompt(); watchRequests(); }
    }

    // Room names come straight from other browsers, so offensive ones are hidden here.

    function shownName(name) {

      var bad = root.KDNameFilter && root.KDNameFilter.isOffensive(name);

      return bad || !name ? 'player' : String(name);

    }


    function openList(id) {
      if (!opts.enablePlayerList) return;
      var players = (lastRoom && lastRoom.players) || {};
      var p = players[id];
      if (!p || !L.resultsReady(players, lastRoom.startAt, serverNow(), roomRoundMs()) || p.score === null) return;
      viewUid = id;
      if ($('roomListName')) {
        $('roomListName').textContent = shownName(p.name) + (id === uid ? ' (you)' : '') + '’s list';
      }
      var ul = $('roomListBreak');
      if (ul) {
        ul.innerHTML = '';
        if (p.breakdown && root.Scoring && root.Scoring.breakdownRows) {
          fillRows(ul, root.Scoring.breakdownRows(p.breakdown));
        }
      }
      var words = $('roomListWords');
      if (words) {
        words.innerHTML = '';
        (p.words || []).forEach(function (item) {
          var li = document.createElement('li');
          var w = document.createElement('span'); w.textContent = item.w;
          var t = document.createElement('span'); t.className = 'tag ' + item.t;
          t.textContent = item.t === 'AB' ? 'Entendre' : item.t;
          li.appendChild(w); li.appendChild(t); words.appendChild(li);
        });
        if (!(p.words || []).length) {
          var none = document.createElement('li'); none.textContent = 'No words entered.'; words.appendChild(none);
        }
      }
      renderResults();
    }

    function kicked() {
      var wasIn = !!code;
      cleanup();
      if (!wasIn) return;
      showOnly('roomChoice');
      if ($('roomNote')) $('roomNote').textContent = 'That room has closed.';
      hideGameOverlays();
    }

    function cleanup() {
      clearInterval(lobbyTick); clearInterval(resultsTick);
      if (roomRef) roomRef.off();
      code = null; roomRef = null; isHost = false; scheduled = false; lastRoom = null; myDone = false;
      myDetail = null; viewUid = null; roundInfo = null;
    }

    function leave() {
      var ref = roomRef, host = isHost;
      cleanup();
      if (ref) {
        if (host) { ref.onDisconnect().cancel(); ref.remove(); }
        else {
          var me = ref.child('players/' + uid);
          me.onDisconnect().cancel();
          me.remove().catch(function () {});   // a finished score stays in the room
        }
      }
      closeToStart();
    }

    function openChoice(from) {
      hideGameOverlays();
      if (from === 'end' && $('end')) $('end').hidden = true;
      if ($('roomNote')) {
        $('roomNote').textContent = enabled() ? '' : 'Private rooms are not set up yet.';
      }
      showOnly('roomChoice');
    }

    function openForm(mode) {
      formMode = mode;
      if ($('roomFormTitle')) $('roomFormTitle').textContent = mode === 'create' ? 'Create room' : 'Join room';
      if ($('roomFormGo')) $('roomFormGo').textContent = mode === 'create' ? 'Create' : 'Join';
      if ($('roomCodeInput')) {
        $('roomCodeInput').hidden = mode === 'create';
        $('roomCodeInput').value = '';
      }
      if ($('roomName')) $('roomName').value = localStorage.getItem(nickKey) || '';
      setErr('');
      showOnly('roomForm');
      if ($('roomName')) $('roomName').focus();
    }

    function copyCode() {
      if (!code) return;
      var note = $('lobbyShareNote');
      var done = function () {
        if (note) note.textContent = 'Room number copied.';
      };
      if (root.navigator && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(code).then(done, function () {
          if (note) note.textContent = 'Room number: ' + code;
        });
      } else if (note) {
        note.textContent = 'Room number: ' + code;
      }
    }

    function bind() {
      if ($('privateRoom')) {
        $('privateRoom').addEventListener('click', function () { openChoice('start'); });
      }
      if ($('privateRoomEnd')) {
        $('privateRoomEnd').addEventListener('click', function () { openChoice('end'); });
      }
      if ($('roomChoiceClose')) {
        $('roomChoiceClose').addEventListener('click', closeToStart);
      }
      if ($('roomCreate')) $('roomCreate').addEventListener('click', function () { openForm('create'); });
      if ($('roomJoin')) $('roomJoin').addEventListener('click', function () { openForm('join'); });
      if ($('roomFormClose')) {
        $('roomFormClose').addEventListener('click', function () { showOnly('roomChoice'); });
      }
      if ($('roomFormGo')) {
        $('roomFormGo').addEventListener('click', function () {
          if (busy) return;
          var name = ($('roomName') && $('roomName').value.trim()) || '';
          if (!name) { setErr('Enter a nickname.'); return; }
          var c = ($('roomCodeInput') && $('roomCodeInput').value.trim()) || '';
          if (formMode === 'join' && !L.isRoomCode(c)) { setErr('Enter the 5-digit room number.'); return; }
          try { localStorage.setItem(nickKey, name); } catch (e) { /* private mode */ }
          setErr(''); setBusy(true);
          var go = formMode === 'create' ? createRoom(name) : joinRoom(c, name);
          go.then(openLobby, function (e) {
            cleanup();
            setErr(e && e.message ? e.message : 'Something went wrong.');
          }).then(function () { setBusy(false); });
        });
      }
      if ($('lobbyStart')) $('lobbyStart').addEventListener('click', start);
      if ($('lobbyLeave')) $('lobbyLeave').addEventListener('click', leave);
      if ($('lobbyCopy')) {
        $('lobbyCopy').addEventListener('click', copyCode);
        if (!$('lobbyInvite')) {
          var invite = document.createElement('button');
          invite.type = 'button'; invite.id = 'lobbyInvite'; invite.className = 'btn';
          invite.textContent = 'Share invite link';
          invite.addEventListener('click', shareInvite);
          $('lobbyCopy').parentNode.insertBefore(invite, $('lobbyCopy').nextSibling);
        }
      }
      if ($('roomResultsClose')) {
        $('roomResultsClose').addEventListener('click', function () {
          viewUid = null;
          showOnly(null);
        });
      }
      if ($('roomRank')) {
        $('roomRank').addEventListener('click', function (e) {
          var id = e.target && e.target.getAttribute && e.target.getAttribute('data-uid');
          if (id) openList(id);
        });
      }
      if ($('roomListBack')) {
        $('roomListBack').addEventListener('click', function () { viewUid = null; renderResults(); });
      }
      if ($('roomResultsLeave')) $('roomResultsLeave').addEventListener('click', leave);
      if (opts.playAgain && $('roomResultsLeave')) {
        var again = document.createElement('button');
        again.type = 'button'; again.id = 'roomAgain'; again.className = 'btn primary'; again.hidden = true;
        again.addEventListener('click', playAgain);
        $('roomResultsLeave').parentNode.insertBefore(again, $('roomResultsLeave'));
      }
    }

    bind();
    openInvite();

    // Points so far, shown for a player who is still going when a long round's time runs out.
    function progress(total) {
      if (!roomRef || myDone) return;
      var mine = (lastRoom && lastRoom.players && lastRoom.players[uid]) || {};
      roomRef.child('players/' + uid).update({ name: mine.name || myName || 'player', joinedAt: mine.joinedAt || stamp(), sofar: total }).catch(function () {});
    }

    var api = { finished: finished, progress: progress, enabled: enabled, open: openChoice };
    root[apiName] = api;
    return api;
  }

  root.PrivateRooms = { mount: mount };
})(typeof window !== 'undefined' ? window : globalThis);
