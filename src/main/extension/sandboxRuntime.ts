/**
 * Código que roda DENTRO da janela isolada, antes do bundle da fonte. Mesmo protocolo da WebView do app:
 * o bundle só enxerga `fetch` (atendido pelo firewall do processo principal) e o registro do provedor.
 */
export const SANDBOX_RUNTIME = `(function () {
  'use strict';
  var bridge = window.__SONARY_SANDBOX__;
  var pending = Object.create(null);
  var seq = 1;
  var provider = null;
  var post = function (msg) { bridge.post(msg); };

  function abortError() { var e = new Error('Aborted'); e.name = 'AbortError'; return e; }

  function sandboxFetch(url, init) {
    init = init || {};
    return new Promise(function (resolve, reject) {
      var signal = init.signal;
      if (signal && signal.aborted) return reject(abortError());
      var id = 'f_' + seq++;
      var headers = {};
      new Headers(init.headers || {}).forEach(function (v, k) { headers[k] = v; });
      var onAbort = function () { delete pending[id]; post({ type: 'http_fetch_abort', id: id }); reject(abortError()); };
      if (signal) signal.addEventListener('abort', onAbort, { once: true });
      pending[id] = {
        done: function () { delete pending[id]; if (signal) signal.removeEventListener('abort', onAbort); },
        resolve: resolve, reject: reject
      };
      post({ type: 'http_fetch', id: id, url: String(url), init: {
        method: init.method ? String(init.method) : 'GET',
        headers: headers,
        body: typeof init.body === 'string' ? init.body : undefined
      } });
    });
  }

  window.fetch = sandboxFetch;
  window.__SONARY_REGISTER_PROVIDER__ = function (p) { provider = p; post({ type: 'ready' }); };
  window.addEventListener('error', function (ev) { post({ type: 'fatal_error', message: String((ev && ev.message) || 'Erro de execução na fonte') }); });

  bridge.onMessage(function (msg) {
    if (msg.type === 'http_fetch_result' || msg.type === 'http_fetch_error') {
      var entry = pending[msg.id];
      if (!entry) return;
      entry.done();
      if (msg.type === 'http_fetch_error') {
        var err = new Error(msg.error.message); err.name = msg.error.name; return entry.reject(err);
      }
      var p = msg.payload;
      entry.resolve({
        ok: p.ok, status: p.status, statusText: p.statusText, url: p.url, headers: new Headers(p.headers),
        text: function () { return Promise.resolve(p.bodyText); },
        json: function () { return Promise.resolve(p.bodyText).then(JSON.parse); }
      });
      return;
    }
    if (msg.type !== 'rpc_call') return;
    Promise.resolve().then(function () {
      if (!provider || typeof provider[msg.method] !== 'function') throw new Error('Método não suportado pela fonte: ' + msg.method);
      return provider[msg.method].apply(provider, msg.args);
    }).then(
      // JSON garante que só dados simples saem da área isolada
      function (result) { post({ type: 'rpc_result', id: msg.id, json: JSON.stringify(result === undefined ? null : result) }); },
      function (e) { post({ type: 'rpc_error', id: msg.id, error: { name: String((e && e.name) || 'Error'), message: String((e && e.message) || e) } }); }
    );
  });
})();
`;
