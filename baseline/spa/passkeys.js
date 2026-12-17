// Passkeys (WebAuthn) for decentespresso.com: the browser half of lib/signin.tcl.
//   decent_passkey_login(dest)  -- the "Sign in with a passkey" button on log-in pages
//   decent_passkey_register(done) -- "Add a passkey on this device" on /support/signin/
//                                  (done: called instead of going to that page)
//   the "Add a passkey?" bar shown once after a password login (pk_offer cookie,
//   lib/signin.tcl signin_passkey_offer_mark); its words come from window.DECENT_PK_T
// The server sends challenges and checks every answer; this file only passes them
// between the server and the browser's passkey support (navigator.credentials).
(function () {
	'use strict';
	if (window.decent_passkey_login) { return; }

	var supported = !!(window.PublicKeyCredential && navigator.credentials && navigator.credentials.create);

	function b64u(buf) {
		var s = '', b = new Uint8Array(buf);
		for (var i = 0; i < b.length; i++) { s += String.fromCharCode(b[i]); }
		return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
	}
	function unb64u(s) {
		s = s.replace(/-/g, '+').replace(/_/g, '/');
		while (s.length % 4) { s += '='; }
		var bin = atob(s), b = new Uint8Array(bin.length);
		for (var i = 0; i < bin.length; i++) { b[i] = bin.charCodeAt(i); }
		return b.buffer;
	}
	function say(msg) {
		var els = document.querySelectorAll('.signin-msg');
		for (var i = 0; i < els.length; i++) { els[i].textContent = msg || ''; }
	}
	function post(action, body) {
		return fetch('/support/signin/passkey?a=' + action, {
			method: 'POST', credentials: 'same-origin',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(body || {})
		}).then(function (r) {
			return r.json().then(function (j) {
				if (!j.ok) { throw new Error(j.error || 'Something went wrong.'); }
				return j;
			});
		});
	}
	// the person closed the passkey prompt: not an error worth shouting about
	function cancelled(e) { return e && (e.name === 'NotAllowedError' || e.name === 'AbortError'); }

	window.decent_passkey_login = function (dest) {
		if (!supported) { say('This browser does not support passkeys.'); return; }
		say('');
		post('login_options').then(function (j) {
			var pk = j.publicKey;
			pk.challenge = unb64u(pk.challenge);
			return navigator.credentials.get({ publicKey: pk });
		}).then(function (cred) {
			var r = cred.response;
			return post('login', {
				id: cred.id,
				clientDataJSON: b64u(r.clientDataJSON),
				authenticatorData: b64u(r.authenticatorData),
				signature: b64u(r.signature),
				userHandle: r.userHandle ? b64u(r.userHandle) : '',
				dest: dest || '/support/'
			});
		}).then(function (j) {
			window.location.href = j.dest || '/support/';
		}).catch(function (e) {
			if (!cancelled(e)) { say(e.message); }
		});
	};

	window.decent_passkey_register = function (done) {
		if (!supported) { say('This browser does not support passkeys.'); return; }
		say('');
		post('reg_options').then(function (j) {
			var pk = j.publicKey;
			pk.challenge = unb64u(pk.challenge);
			pk.user.id = unb64u(pk.user.id);
			(pk.excludeCredentials || []).forEach(function (c) { c.id = unb64u(c.id); });
			return navigator.credentials.create({ publicKey: pk });
		}).then(function (cred) {
			var r = cred.response;
			// getPublicKey() gives the key in standard (SPKI) form, so the server
			// needs no CBOR decoder
			if (!r.getPublicKey || !r.getAuthenticatorData) { throw new Error('Please update this browser to save a passkey.'); }
			var key = r.getPublicKey();
			if (!key) { throw new Error('This device\'s passkey type is not supported.'); }
			return post('reg', {
				id: cred.id,
				clientDataJSON: b64u(r.clientDataJSON),
				authenticatorData: b64u(r.getAuthenticatorData()),
				publicKey: b64u(key),
				alg: r.getPublicKeyAlgorithm(),
				transports: r.getTransports ? r.getTransports() : []
			});
		}).then(function () {
			if (done) { done(null); return; }
			window.location.href = '/support/signin/?added=1';
		}).catch(function (e) {
			var msg = '';
			if (e && e.name === 'InvalidStateError') { msg = 'This device already has a passkey for your account.'; }
			else if (!cancelled(e)) { msg = e.message; }
			if (done) { done(e || new Error(''), msg); return; }
			if (msg) { say(msg); }
		});
	};

	// ---- "Add a passkey?" after a password login ----
	function T(k, en) { var t = window.DECENT_PK_T; return (t && t[k]) || en; }
	function cookie(name) {
		var m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
		return m ? m[1] : '';
	}
	function offer() {
		if (!cookie('pk_offer')) { return; }
		document.cookie = 'pk_offer=; path=/; max-age=0';
		try { if (localStorage.getItem('decent_pk_offer_off')) { return; } } catch (e) {}
		if (!supported || !PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable) { return; }
		PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().then(function (ok) {
			if (!ok) { return; }
			var bar = document.createElement('div');
			bar.className = 'decent-pk-offer';
			bar.setAttribute('role', 'dialog');
			bar.style.cssText = 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:99999;max-width:min(560px,calc(100% - 24px));box-sizing:border-box;background:#fff;color:#222;border:1px solid #ccc;border-radius:12px;box-shadow:0 6px 24px rgba(0,0,0,.18);padding:14px 16px;font:15px/1.4 system-ui,-apple-system,sans-serif;display:flex;flex-wrap:wrap;gap:10px;align-items:center';
			var txt = document.createElement('span');
			txt.style.cssText = 'flex:1 1 240px';
			txt.textContent = T('offer', 'Sign in faster next time with Face ID, your fingerprint or your device PIN.');
			var add = document.createElement('button');
			add.type = 'button';
			add.textContent = T('add', 'Add a passkey');
			add.style.cssText = 'background:#385a92;color:#fff;border:0;border-radius:8px;padding:8px 14px;font:inherit;cursor:pointer';
			var no = document.createElement('button');
			no.type = 'button';
			no.textContent = T('notnow', 'Not now');
			no.style.cssText = 'background:none;color:#555;border:0;padding:8px 6px;font:inherit;cursor:pointer;text-decoration:underline';
			no.onclick = function () {
				try { localStorage.setItem('decent_pk_offer_off', '1'); } catch (e) {}
				bar.remove();
			};
			add.onclick = function () {
				add.disabled = true;
				window.decent_passkey_register(function (err, msg) {
					add.disabled = false;
					if (!err) {
						txt.textContent = T('added', 'Passkey added. Next time, choose "Sign in with a passkey".');
						add.remove(); no.remove();
						setTimeout(function () { bar.remove(); }, 6000);
					} else if (msg) { txt.textContent = msg; }
				});
			};
			bar.appendChild(txt); bar.appendChild(add); bar.appendChild(no);
			document.body.appendChild(bar);
		}).catch(function () {});
	}

	// show the passkey button only where passkeys work
	function reveal() {
		if (!supported) { return; }
		var b = document.querySelectorAll('.signin-passkey');
		for (var i = 0; i < b.length; i++) { b[i].hidden = false; }
	}
	function ready() { reveal(); offer(); }
	if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', ready); } else { ready(); }
})();
