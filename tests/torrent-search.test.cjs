// Drive the bundled card, activity, parser and transport with a controlled clock.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {test} = require('node:test');

const bundle = fs.readFileSync(path.join(__dirname, '../app.min.js'), 'utf8');

function extract(start, end) {
  const first = bundle.indexOf(start.startsWith('  ') ? '\n' + start : start);
  const last = bundle.indexOf(end.startsWith('  ') ? '\n' + end : end, first + start.length);
  assert.ok(first >= 0 && last > first, start);
  return bundle.slice(first, last);
}

function declaration(name, type = 'function') {
  return extract('  ' + type + ' ' + name + (type === 'function' ? '(' : ' = '), type === 'function' ? '\n  }' : '\n  };') +
    (type === 'function' ? '\n  }\n' : '\n  };\n');
}

function clock() {
  let now = 0, id = 0;
  const timers = new Map();
  return {
    now: () => now,
    set(callback, delay) {
      timers.set(++id, {id, at: now + delay, callback});
      return id;
    },
    clear: id => timers.delete(id),
    tick(duration) {
      const end = now + duration;
      while (timers.size) {
        const next = [...timers.values()].sort((a, b) => a.at - b.at || a.id - b.id)[0];
        if (next.at > end) break;
        now = next.at;
        timers.delete(next.id);
        next.callback();
      }
      now = end;
    }
  };
}

// Model the jQuery methods used by the extracted UI. The bundle supplies all event handlers.
class Node {
  constructor(label) {
    this.label = label;
    this.children = [];
    this.queries = new Map();
    this.handlers = new Map();
    this.classes = new Set();
    this.fields = {};
    this.classList = {remove: value => this.removeClass(value)};
    this.length = 1;
    this[0] = this;
  }
  find(query) {
    if (!this.queries.has(query)) this.queries.set(query, new Node(query));
    return this.queries.get(query);
  }
  append(...children) { this.children.push(...children); return this; }
  prepend(child) { this.children.unshift(child); return this; }
  addClass(value) { this.classes.add(value); return this; }
  removeClass(value) { this.classes.delete(value); return this; }
  toggleClass(value, on) { return on ? this.addClass(value) : this.removeClass(value); }
  hasClass(value) { return this.classes.has(value); }
  remove() { this.removed = true; }
  text(value) { this.description = String(value); return this; }
  html() { return this; }
  eq() { return this; }
  filter() { return this; }
  each(visit) { visit.call(this); return this; }
  attr() { return undefined; }
  data(name) { return this.fields[name]; }
  on(event, handler) { this.handlers.set(event, handler); return this; }
  trigger(event) {
    assert.ok(this.handlers.has(event), this.label + ' handles ' + event);
    this.handlers.get(event)({target: this});
  }
}

const row = {
  Title: 'Fixture & Film (2026) 1080p', Tracker: 'Jackett fixture', Seed: '4', Peer: '1',
  Size: '2 GiB', CreateDate: '2026-10-01', Magnet: 'magnet:?xt=urn:btih:fixture'
};
const card = {
  id: 42, title: 'Fixture & Film', original_title: 'Fixture & Film', release_date: '2026-01-01', genres: []
};
const query = 'Fixture & Film 2026';
const connect = 'torrent_error_connect: torrent_parser_no_responce';

function device({android = false, mode = 'torznab', stored = {}, reserve = {}, reply} = {}) {
  const time = clock();
  const requests = [], activityEvents = [], notices = [];
  const items = {parser_torrent_type: 'torrserver', torrserver_search_type: mode,
    parser_use: 'true', parse_lang: 'df_year', torrserver_url: 'https://first.test/root/ts/', ...stored};
  const localStorage = {
    getItem: key => Object.hasOwn(items, key) ? items[key] : null,
    setItem: (key, value) => { items[key] = String(value); },
    removeItem: key => { delete items[key]; }
  };
  const $ = value => value instanceof Node ? value : new Node(value);
  function transport(params, success, error) {
    const url = new URL(params.url);
    const request = {url: url.href, host: url.host, path: url.pathname, query: url.searchParams.get('query'),
      timeout: params.timeout, began: time.now(), headers: params.headers};
    requests.push(request);
    const response = reply?.(request, requests) || {after: 10, data: [row]};
    request.respond = () => success(structuredClone(response.data ?? [row]));
    request.reject = () => error({status: response.status || 0}, response.status ? 'error' : 'timeout');
    const timeout = time.set(() => {
      request.timedOut = time.now();
      time.clear(pending);
      error({status: 0}, 'timeout');
    }, params.timeout);
    const pending = time.set(() => {
      time.clear(timeout);
      if (response.status) request.reject(); else request.respond();
    }, response.after);
  }
  $.ajax = params => transport(params, params.success, params.error);

  const controllers = {};
  let menu;
  const context = vm.createContext({
    console: {log() {}, error(...args) { assert.fail(args.join(' ')); }},
    window: {localStorage, location: {protocol: 'https:'}, history: {pushState() {}}, lampa_settings: {torrents_use: true}},
    setTimeout: time.set, clearTimeout: time.clear,
    $,
    Lang: {translate: key => ({terminal_update: 'Update', player_size_default_title: 'Default'}[key] ?? key.toString().replace('#{player_size_default_title}', 'Default'))},
    Platform: {is: name => android && name === 'android'},
    Android: {httpReq: (params, callbacks) => transport(params, callbacks.complite, callbacks.error)},
    Mirrors: {connected: () => true},
    object$2: {cub_mirrors: [], cub_domain: 'cub.test'},
    Base64: {encode: value => Buffer.from(value).toString('base64')},
    Noty: {show: notice => notices.push(notice)},
    Lampa: {Listener: {send(type, event) { if (type === 'activity') activityEvents.push(event); }}},
    Cache: {
      getData: () => ({then(next) { next(Object.entries(reserve).map(([key, value]) => ({key, value}))); return {catch() {}}; }}),
      deleteData: () => ({catch() {}})
    },
    defaults: {}, values: {},
    Select: {show: data => { menu = data; }},
    Head: {title() {}}, Props: function () {},
    Background: {immediately() {}, change() {}},
    Controller: {
      add: (name, controller) => { controllers[name] = controller; },
      toggle(name) { controllers[name]?.toggle?.(); },
      enabled: () => ({name: 'settings_component'}),
      clear() {}, collectionSet() {}, collectionFocus() {}
    },
    Navigator: {remove() {}}, Layer: {update() {}},
    TMDB: {img() {}},
    Template: {
      js: name => $(name),
      get(name, params) {
        const node = $(name);
        node.params = params;
        return node;
      }
    },
    Scroll: function () {
      const body = $('scroll');
      Object.assign(this, {
        append: node => body.append(node), render: () => body, body: () => body, minus() {}, destroy() {}
      });
    },
    Explorer$1: function () {
      const root = $('explorer');
      Object.assign(this, {
        render: () => root, appendHead: head => root.find('.explorer__files-head').append(head),
        appendFiles: files => root.append(files), destroy: () => root.remove()
      });
    },
    WatchedHistory: function () { this.render = () => $('history'); },
    Listener: function () { this.listener = {follow() {}}; this.destroy = () => {}; },
    _toConsumableArray: Array.from,
    bad_mirrors: {}
  });

  const storage = declaration('Storage', 'var');
  const storageListener = storage.match(/listener: ([\w$]+)/)[1];
  const activity = declaration('Activity', 'var');
  const methods = Object.fromEntries([...activity.matchAll(/(\w+): ([\w$]+),?/g)].map(match => match.slice(1)));
  const load = source => vm.runInContext(source, context);

  load(extract('  function _classCallCheck(', '  function _toConsumableArray('));
  load(extract('  function Subscribe$1(', '  function toObject('));
  load(extract('  function toObject(', '\n  var Arrays = ') + declaration('Arrays', 'var'));
  load(extract('  var HOST_FAILS = ', '  var CHECK_TIMEOUT = '));
  load(declaration('Request'));
  load(extract('  // svtlv: keep a working TorrServer', '  /**\n   * Возвращает список торрентов'));
  load("var Torserver = {request: torrserverRequest, url: " + declaration('Torserver', 'var').match(/\burl: ([\w$]+)/)[1] + "};");
  load(extract('  var ' + storageListener + ' = Subscribe', '  var Storage = {') + storage);
  load(['select', 'parserTimeoutDefaultLabel', 'bind', 'update$3', 'updateInfuseLaunchVisibility', 'isInfusePlayerSelected', 'field$1']
    .map(name => declaration(name)).join(''));
  load(extract("  select('parser_torrent_type',", "  select('background_type',"));
  load(extract("  select('jackett_url',", "  select('torrserver_url',"));
  load(extract("  select('torrserver_search_type',", "  select('subtitles_size',"));
  load(extract("  select('parse_timeout',", "  select('player_rewind',"));
  load(['checkEmptyUrl', 'buildUrl$1', 'addUrlComponent', 'strToTime', 'sizeToBytes', 'bytesToSize', 'shortText', 'hash$2']
    .map(name => declaration(name)).join(''));
  load(extract('  var network$1 = new Request();', '  var Parser = ') + declaration('Parser', 'var') +
    extract('  var voices$1', '  /**\n   * Компонент "Torrents"'));
  load(declaration('component$j') + declaration('Filter') + extract('  var Emit = ', '\n  }();') + '\n  }();');
  load(extract('  var Empty = ', '\n  }(Emit);') + '\n  }(Emit);');
  load(extract('  var ActivitySlide = ', '\n  }();') + '\n  }();');
  load(extract('  function limit()', '  function last()') + declaration(methods.replace));
  load(extract('  var Torrents = ', '\n  var Subscribed = '));
  context.Activity = Object.fromEntries(['all', 'push', 'back', 'backward', 'replace', 'active'].map(key => [key, context[methods[key]]]));
  context.Activity.listener = context.Subscribe$2();
  Object.assign(context, {
    Params: {field: context.field$1},
    activities: [], slides: $('slides'), maxsave: 5, base: false, callback: false,
    listener$3: context.Activity.listener, listener$1: context.Subscribe$2(),
    Component: {create: params => new context.component$j(params)},
    Utils$1: {
      checkEmptyUrl: context.checkEmptyUrl, buildUrl: context.buildUrl$1, addUrlComponent: context.addUrlComponent,
      strToTime: context.strToTime,
      sizeToBytes: context.sizeToBytes, bytesToSize: context.bytesToSize, shortText: context.shortText, hash: context.hash$2,
      clearCard: value => value, cardImgBackgroundBlur() {}, parseTime: () => ({full: 'fixture date'})
    }
  });
  context.Storage.task(() => {});

  const cardNode = $('card');
  context.Torrents.onCreate.call({card: {...card}, html: cardNode});
  context.activities.push({
    component: 'full', activity: {pause() {}, start() {}, render: () => cardNode}
  });
  const enter = () => {
    cardNode.find('.view--torrent').trigger('hover:enter');
    const activity = context.Activity.active();
    return {activity, screen: activity.activity.component.render()};
  };
  const activeScreen = () => context.Activity.active().activity.component.render();
  const update = screen => {
    const empty = screen.children.find(child => child.label === 'empty');
    assert.ok(empty, 'empty screen');
    const button = empty.find('.empty__footer').children.find(child => child.label === '<div class="simple-button selector">Update</div>');
    assert.ok(button, 'Update is a remote selector');
    button.trigger('hover:enter');
    return activeScreen();
  };
  const settings = () => {
    const fields = Object.fromEntries(['parse_timeout', 'parser_torrent_type', 'torrserver_search_type'].map(name => {
      const elem = $(name);
      elem.fields = {name, type: 'select'};
      return [name, elem];
    }));
    const rows = Object.values(fields);
    const controls = {
      on(event, callback) { rows.forEach(row => row.on(event, callback)); return this; },
      each(callback) { rows.forEach(row => callback.call(row)); return this; },
      eq(index) { return rows[index]; },
      filter(selector) { assert.equal(selector, '[data-name="parse_timeout"]'); return fields.parse_timeout; }
    };
    context.bind(controls);
    const display = () => fields.parse_timeout.find('.settings-param__value').description;
    const open = (name = 'parse_timeout') => {
      fields[name].trigger('hover:enter');
      return menu;
    };
    const select = (key, name) => {
      const dialog = open(name);
      const option = dialog.items.find(item => item.value === key);
      assert.ok(option, 'setting choice ' + key);
      dialog.onSelect(option);
    };
    return {display, open, select};
  };

  return {
    context, time, requests, activityEvents, notices, items, enter, update, settings,
    back: () => controllers.content.back()
  };
}

function description(screen) {
  return screen.children.find(node => node.label === 'empty')?.params.descr ??
    screen.children.find(node => node.label === 'scroll')?.children
      .find(node => node.label === 'empty_filter')?.find('.empty-filter__subtitle').description;
}

function titles(screen) {
  return (screen.children.find(node => node.label === 'scroll')?.children ?? [])
    .filter(node => node.label === 'torrent').map(node => node.params.title);
}

for (const android of [false, true]) {
  for (const mode of ['torznab', 'both']) {
    for (const timedOut of [false, true]) {
      const scenario = timedOut ? '15-second override and Update' : 'cold first search';
      test(scenario + ' in ' + mode + ', Android=' + android, () => {
        const d = device({
          mode, android, stored: timedOut ? {parse_timeout: '15'} : {},
          reply: (request, all) => request.path === '/root/search/'
            ? {after: 100, data: []}
            : {after: all.some(earlier => earlier !== request && earlier.path === request.path) ? 2000 : 40000, data: [row]}
        });
        // Reading a default must not turn a missing value into an override.
        d.context.Storage.get('parse_timeout', '15');
        d.context.Storage.field('parse_timeout');
        const {activity, screen} = d.enter();
        assert.equal(activity.search, query);
        assert.deepEqual(d.requests.map(request => request.query), mode === 'both' ? [query, query] : [query]);
        const torznabTimeout = timedOut ? 15000 : 50000;
        assert.deepEqual(d.requests.map(request => request.timeout),
          mode === 'both' ? [15000, torznabTimeout] : [torznabTimeout]);

        d.time.tick(14999);
        assert.equal(description(screen), undefined);
        assert.deepEqual(titles(screen), []);
        d.time.tick(1);
        if (!timedOut) {
          assert.equal(description(screen), undefined);
          d.time.tick(24999);
          assert.deepEqual(titles(screen), []);
          d.time.tick(1);
          assert.deepEqual(titles(screen), [row.Title]);
          return;
        }

        assert.equal(d.requests.at(-1).timedOut, 15000);
        assert.equal(description(screen), mode === 'both' ? 'search_nofound' : connect + ' (https://first.test/root/ts//torznab/search/)');
        const updated = d.update(screen);
        assert.ok(screen.removed, 'Update destroys the old activity');
        assert.ok(d.activityEvents.some(event => event.type === 'destroy' && event.object === activity));
        assert.notEqual(d.context.Activity.active(), activity);
        assert.equal(d.context.Activity.active().search, query);
        assert.ok(d.requests.every(request => request.query === query));
        d.time.tick(1999);
        assert.deepEqual(titles(updated), []);
        d.time.tick(1);
        assert.deepEqual(titles(updated), [row.Title]);
      });
    }
  }
}

for (const [provider, path, queryKey, data] of [
  ['jackett', '/api/v2.0/indexers/all/results', 'Query', {Results: []}],
  ['prowlarr', '/api/v1/search', 'query', []]
]) {
  for (const android of [false, true]) {
    test('direct ' + provider + ' defaults to 15 seconds and honors an override, Android=' + android, () => {
      const base = 'https://parser.test';
      const d = device({
        android, stored: {parser_torrent_type: provider, [provider + '_url']: base},
        reply: () => ({after: 15001, data})
      });
      const {screen} = d.enter();
      assert.equal(d.requests.length, 1);
      const [request] = d.requests;
      assert.equal(request.path, path);
      assert.equal(new URL(request.url).searchParams.get(queryKey), query);
      assert.equal(request.timeout, 15000);
      d.time.tick(14999);
      assert.equal(description(screen), undefined);
      d.time.tick(1);
      assert.equal(request.timedOut, 15000);
      assert.equal(description(screen), connect + ' (' + base + ')');

      d.settings().select('30');
      const updated = d.update(screen);
      assert.equal(d.requests.length, 2);
      assert.equal(d.requests[1].url, request.url);
      assert.equal(d.requests[1].timeout, 30000);
      d.time.tick(15000);
      assert.equal(description(updated), undefined);
      d.time.tick(1);
      assert.equal(description(updated), 'search_nofound');
    });
  }
}

test('timely empty, HTTP errors, invalid payload and filtered rows use distinct screens', () => {
  for (const [response, expected, stored] of [
    [{data: []}, 'search_nofound'],
    [{status: 502}, connect + ' (https://first.test/root/ts//torznab/search/)'],
    [{data: {invalid: true}}, connect + ' (https://first.test/root/ts//torznab/search/)'],
    [{data: [null]}, connect + ' (https://first.test/root/ts//torznab/search/)'],
    [{data: [{Title: 42}]}, connect + ' (https://first.test/root/ts//torznab/search/)'],
    [{data: [row]}, 'empty_text', {torrents_filter: JSON.stringify({quality: ['4k']})}]
  ]) {
    const d = device({stored, reply: () => ({after: 10, ...response})});
    const {screen} = d.enter();
    d.time.tick(10);
    assert.equal(description(screen), expected);
    assert.deepEqual(titles(screen), []);
    assert.equal(d.requests.length, 1);
  }
});

test('a search with no usable rows tries the other TorrServer link', () => {
  for (const invalid of [{}, {...row, Tracker: undefined}, {...row, Tracker: null}, {...row, Tracker: 42}]) {
    const d = device({
      stored: {torrserver_url_two: 'https://second.test/root'},
      reply: request => ({after: 10, data: request.host === 'first.test' ? [invalid] : [row]})
    });
    const {screen} = d.enter();
    d.time.tick(20);
    assert.deepEqual(d.requests.map(request => request.host), ['first.test', 'second.test']);
    assert.deepEqual(titles(screen), [row.Title]);
  }
});

for (const mode of ['torznab', 'both']) {
  test('mixed search rows keep usable results in ' + mode, () => {
    const d = device({
      mode,
      stored: {torrserver_url_two: 'https://second.test/root'},
      reply: request => ({after: 10, data: request.path === '/root/search/'
        ? [] : [{...row, Title: ' '}, row, {...row, Tracker: null}]})
    });
    const {screen} = d.enter();
    d.time.tick(10);
    assert.deepEqual(titles(screen), [row.Title]);
    assert.ok(d.requests.every(request => request.host === 'first.test'));
  });
}

test('the tracker filter still matches a usable row in a mixed response', () => {
  const other = {...row, Title: 'Other release', Tracker: 'Other tracker'};
  const d = device({
    stored: {torrents_filter: JSON.stringify({tracker: [row.Tracker]})},
    reply: () => ({after: 10, data: [other, {...row, Tracker: 42}, row]})
  });
  const {screen} = d.enter();
  d.time.tick(10);
  assert.deepEqual(titles(screen), [row.Title]);
});

test('timeout settings display the current default and restore it after a numeric choice', () => {
  const d = device({reply: () => ({after: 10, data: []})});
  const settings = d.settings();
  assert.equal(settings.display(), 'Default (50 s)');
  assert.equal(settings.open().items.find(item => item.selected).value, 'default');
  assert.equal(d.context.Storage.field('parse_timeout'), 15);

  settings.select('both', 'torrserver_search_type');
  assert.equal(settings.display(), 'Default (RuTor 15 s / Torznab 50 s)');
  const before = d.enter();
  d.time.tick(10);
  assert.deepEqual(d.requests.map(request => request.timeout), [15000, 50000]);

  settings.select('30');
  assert.equal(settings.display(), '30');
  const next = d.update(before.screen);
  d.time.tick(10);
  assert.deepEqual(d.requests.slice(-2).map(request => request.timeout), [30000, 30000]);

  settings.select('default');
  assert.equal(d.items.parse_timeout, '');
  assert.equal(d.context.Storage.get('parse_timeout', '15'), 15);
  assert.equal(settings.display(), 'Default (RuTor 15 s / Torznab 50 s)');
  const restored = d.update(next);
  assert.deepEqual(d.requests.slice(-2).map(request => request.timeout), [15000, 50000]);
  d.time.tick(10);
  settings.select('rutor', 'torrserver_search_type');
  assert.equal(settings.display(), 'Default (15 s)');
  d.update(restored);
  assert.equal(d.requests.at(-1).timeout, 15000);
  settings.select('jackett', 'parser_torrent_type');
  assert.equal(settings.display(), 'Default (15 s)');
});

test('an unlisted numeric timeout in reserve storage applies to both providers', () => {
  const d = device({mode: 'both', reserve: {parse_timeout: 45}});
  d.enter();
  assert.deepEqual(d.requests.map(request => request.timeout), [45000, 45000]);
  const settings = d.settings();
  assert.equal(settings.display(), '45');
  assert.equal(settings.open().items.find(item => item.selected).value, '45');
});

for (const android of [false, true]) {
  for (const selected of ['one', 'two']) {
    test('Torznab falls back from link ' + selected + ', Android=' + android, () => {
      const firstHost = selected === 'one' ? 'first.test' : 'second.test';
      const secondHost = selected === 'one' ? 'second.test' : 'first.test';
      const d = device({
        android, stored: {torrserver_use_link: selected, torrserver_url_two: 'second.test/path/ts',
          parse_timeout: '15', torrserver_auth: 'true', torrserver_login: 'fixture', torrserver_password: 'secret'},
        reply: request => request.host === firstHost ? {after: 16000, data: [row]} : {after: 100, data: [row]}
      });
      const {screen} = d.enter();
      d.time.tick(15100);
      const urls = {
        'first.test': 'https://first.test/root/torznab/search/?query=Fixture%20%26%20Film%202026',
        'second.test': 'https://second.test/path/torznab/search/?query=Fixture%20%26%20Film%202026'
      };
      assert.deepEqual(d.requests.map(request => request.url), [urls[firstHost], urls[secondHost]]);
      assert.deepEqual(d.requests.map(request => [request.began, request.timeout]), [[0, 15000], [15000, 15000]]);
      assert.ok(d.requests.every(request => request.headers.Authorization === 'Basic Zml4dHVyZTpzZWNyZXQ='));
      assert.deepEqual(titles(screen), [row.Title]);
      assert.equal(d.notices.length, 1);
    });
  }
}

for (const android of [false, true]) {
  test('each distinct Torznab endpoint gets one full default timeout, Android=' + android, () => {
    const d = device({
      android, stored: {torrserver_url_two: 'https://second.test/root'}, reply: () => ({after: 60000, data: [row]})
    });
    const {screen} = d.enter();
    d.time.tick(99999);
    assert.equal(description(screen), undefined);
    d.time.tick(1);
    assert.deepEqual(d.requests.map(request => [request.began, request.timeout, request.timedOut]),
      [[0, 50000, 50000], [50000, 50000, 100000]]);
    assert.match(description(screen), /^torrent_error_connect/);
  });

  test('an empty Torznab response completes the search on the first link, Android=' + android, () => {
    const d = device({
      android, stored: {torrserver_url_two: 'https://second.test/root'}, reply: () => ({after: 10, data: []})
    });
    const {screen} = d.enter();
    d.time.tick(10);
    assert.deepEqual(d.requests.map(request => request.host), ['first.test']);
    assert.equal(description(screen), 'search_nofound');
  });
}

for (const selected of ['one', 'two']) {
  test('a /ts suffix does not create a second search endpoint when link ' + selected + ' is selected', () => {
    const d = device({
      stored: {torrserver_use_link: selected, torrserver_url_two: 'first.test/root/'},
      reply: () => ({after: 10, status: 502})
    });
    const {screen} = d.enter();
    d.time.tick(20);
    assert.deepEqual(d.requests.map(request => request.url),
      ['https://first.test/root/torznab/search/?query=Fixture%20%26%20Film%202026']);
    assert.match(description(screen), /^torrent_error_connect/);
  });
}

test('explicit default ports and host case do not create a second search endpoint', () => {
  for (const [scheme, port] of [['http', 80], ['https', 443]]) {
    const d = device({
      stored: {torrserver_url: `${scheme}://first.test/root/ts/`, torrserver_url_two: `${scheme}://FIRST.test:${port}/root`},
      reply: () => ({after: 10, status: 502})
    });
    const {screen} = d.enter();
    d.time.tick(20);
    assert.deepEqual(d.requests.map(request => request.host), ['first.test']);
    assert.match(description(screen), /^torrent_error_connect/);
  }
});

test('a TorrServer hostname named ts stays in the search URL', () => {
  const d = device({stored: {torrserver_url: 'https://ts//'}});
  const {screen} = d.enter();
  d.time.tick(10);
  assert.deepEqual(d.requests.map(request => [request.host, request.path]), [['ts', '/torznab/search/']]);
  assert.deepEqual(titles(screen), [row.Title]);
});

for (const url of ['https://svtlvtv.fly.dev/torrserver', 'https://svtlvtv.fly.dev/torrserver/']) {
  test('search keeps the /torrserver base path of ' + url, () => {
    const d = device({mode: 'both', stored: {torrserver_url: url}});
    const {screen} = d.enter();
    d.time.tick(10);
    assert.deepEqual(d.requests.map(request => [request.host, request.path]), [
      ['svtlvtv.fly.dev', '/torrserver/search/'],
      ['svtlvtv.fly.dev', '/torrserver/torznab/search/']
    ]);
    assert.deepEqual(titles(screen), [row.Title]);
  });
}

test('Both mode keeps provider precedence and reports an error if both providers fail', () => {
  const duplicate = device({
    mode: 'both',
    reply: request => ({after: request.path === '/root/search/' ? 100 : 10,
      data: [{...row, Title: request.path === '/root/search/' ? 'RuTor copy' : row.Title}]})
  });
  const {screen} = duplicate.enter();
  duplicate.time.tick(10);
  assert.deepEqual(titles(screen), []);
  duplicate.time.tick(90);
  assert.deepEqual(titles(screen), ['RuTor copy']);

  const errors = device({mode: 'both', reply: () => ({after: 10, status: 502})});
  const failed = errors.enter();
  errors.time.tick(10);
  assert.match(description(failed.screen), /^torrent_error_connect/);
});

for (const method of ['remote', 'activity']) {
  test('Back cancels the pending search callback and prevents fallback through ' + method, () => {
    const d = device({stored: {torrserver_url_two: 'https://second.test/root'}, reply: () => ({after: 100, status: 502})});
    const {screen} = d.enter();
    if (method === 'remote') d.back(); else d.context.Activity.back();
    d.time.tick(100);
    assert.equal(d.requests.length, 1);
    assert.equal(description(screen), undefined);
    d.time.tick(100);
    assert.ok(screen.removed);
  });
}

test('delayed destruction after Back cancels only the old activity search', () => {
  const d = device({reply: () => ({after: 400, data: [row]})});
  const old = d.enter();
  d.context.Activity.back();
  const current = d.enter();
  d.time.tick(200);
  assert.ok(old.screen.removed);
  assert.equal(current.screen.removed, undefined);
  d.time.tick(200);
  assert.deepEqual(titles(old.screen), []);
  assert.deepEqual(titles(current.screen), [row.Title]);
});

test('replacement cancels a pending fallback without cancelling the next search', () => {
  const d = device({
    stored: {torrserver_url_two: 'https://second.test/root'},
    reply: (request, all) => all.length === 1 ? {after: 10, status: 502} : {after: 100, data: [row]}
  });
  const old = d.enter();
  d.time.tick(10);
  assert.equal(d.requests[1].host, 'second.test');
  d.context.Activity.replace();
  const current = d.context.Activity.active().activity.component.render();
  d.time.tick(100);
  assert.deepEqual(titles(old.screen), []);
  assert.deepEqual(titles(current), [row.Title]);
  assert.equal(d.context.Torserver.url(), 'https://first.test/root/ts/');
});

test('a connection change fences stale success and failure callbacks even if the setting changes back', () => {
  for (const link of ['first.test', 'second.test']) {
    const d = device({
      stored: {torrserver_url_two: 'https://second.test/root'},
      reply: (request, all) => all.length === 1 && link === 'second.test'
        ? {after: 10, status: 502} : {after: 100, data: [row]}
    });
    const {screen} = d.enter();
    d.time.tick(10);
    const pending = d.requests.at(-1);
    assert.equal(pending.host, link);
    d.context.Storage.set('torrserver_url_two', 'https://edited.test');
    d.context.Storage.set('torrserver_url_two', 'https://second.test/root');
    const attempts = d.requests.length;
    pending.reject();
    d.time.tick(100);
    assert.equal(d.requests.length, attempts);
    assert.equal(description(screen), undefined);
    assert.deepEqual(titles(screen), []);
    assert.deepEqual(d.notices, []);
  }
});
