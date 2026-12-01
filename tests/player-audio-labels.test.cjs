const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {test} = require('node:test');

const bundle = fs.readFileSync(path.join(__dirname, '../app.min.js'), 'utf8');

function section(first, last) {
  const start = bundle.indexOf('\n  ' + first);
  const end = bundle.indexOf('\n  ' + last, start + 1);
  assert.ok(start >= 0 && end > start, first + ' through ' + last);
  return bundle.slice(start, end);
}

function fn(name) {
  return section('function ' + name + '(', '}') + '\n  }';
}

function node() {
  const children = new Map();
  const events = new Map();
  const classes = new Set();
  let text = '';
  const result = {
    find(selector) {
      if (!children.has(selector)) children.set(selector, node());
      return children.get(selector);
    },
    on(event, callback) { events.set(event, callback); return result; },
    enter() { events.get('hover:enter')(); },
    toggleClass(name, enabled) {
      if (enabled) classes.add(name); else classes.delete(name);
      return result;
    },
    addClass(name) { return result.toggleClass(name, true); },
    removeClass(name) { return result.toggleClass(name, false); },
    hasClass(name) { return classes.has(name); },
    text(value) { text = value; return result; },
    readText() { return text; }
  };
  for (const method of ['append', 'remove', 'css', 'data']) result[method] = () => result;
  return result;
}

function menu({language = 'en'} = {}) {
  const requests = new Map();
  const controls = new Map();
  const playerEvents = new Map();
  const manifestEvents = new Map();
  const rows = [];
  const body = node();
  const routes = [];
  const hls = {audioTrack: 0, audioTracks: []};
  const dash = {tracks: [], getTracksFor: () => dash.tracks, setCurrentTrack: track => { dash.current = track; }};
  function Hls() {
    this.audioTracks = hls.audioTracks;
    this.subtitleTracks = [];
    this.loadSource = () => {};
    this.on = (event, callback) => manifestEvents.set(event, callback);
  }
  Hls.Events = {ERROR: 'error', MANIFEST_LOADED: 'manifest'};
  let focused = 'player_panel';
  const context = vm.createContext({
    console: {log() {}},
    $: markup => {
      if (markup === 'body') return body;
      const item = node();
      item.markup = markup;
      const title = /<div class="selectbox-item__title">(.*?)<\/div>/.exec(markup);
      if (title) item.find('.selectbox-item__title').text(title[1]);
      return item;
    },
    Html: {elem(name) {
      if (!controls.has(name)) controls.set(name, node());
      return controls.get(name);
    }},
    Scroll: function () {
      this.render = this.body = node;
      this.addSwipeDown = this.reset = () => {};
      this.clear = () => { rows.length = 0; };
      this.append = row => rows.push(row);
    },
    Request: function () {
      this.timeout = this.clear = () => {};
      this.silent = (url, ready) => requests.set(url, ready);
    },
    Subscribe$2: () => ({send() {}}),
    Lang: {translate: (key, code = language) => ({player_unknown: 'Unknown',
      filter_lang_ru: code === 'ru' ? 'Русский' : 'Russian'})[key] || key},
    Arrays: {isArray: Array.isArray},
    Utils$1: {},
    Controller: {
      enabled: () => ({name: focused}),
      toggle: name => { focused = name; },
      add() {}, windowOpen() {}, windowClose() {}
    },
    Activity: {mixState() {}},
    window: {innerWidth: 1920},
    _typeof: value => typeof value,
    Hls,
    _hls: hls,
    _dash: dash,
    HlsStream: {setupAudioTracks: () => context.setupAudioTracks$1(), buildLevels() {}},
    DashStream: {setupAudioTracks: () => context.setupAudioTracks(), buildLevels() {}},
    _video: {audioTracks: []},
    params$2: {},
    subsview() {},
    WebOSManager: {handleLoaded: () => false},
    listener$9: {send: (event, data) => {
      assert.equal(event, 'tracks');
      context.Option.setTracks(data.tracks);
    }},
    listener$7: {send() {}},
    launch_player: null,
    start$6: data => context.Option.setTranslates(data.translate || {}),
    Player: {listener: {follow: (event, callback) => playerEvents.set(event, callback)}},
    PlayerPanel: {setTracks: tracks => context.Option.setTracks(tracks)},
    PlayerVideo: {
      video: () => ({currentTime: 0}),
      destroy() {},
      url: url => routes.push(url)
    },
    Subtitles: {suspend() {}, resume() {}},
    Torserver: {url: () => 'http://server', gstWork: () => true, toPlayUrl: url => url},
    SubsTorserver: {fileIndex: () => 1}
  });
  vm.runInContext([
    section('var html$25 =', 'var html$22 ='),
    'var templates = {selectbox: html$25, selectbox_item: html$24, selectbox_icon: html$23, test: "Substituted"};',
    fn('get$g'), 'var Template = {get: get$g};',
    fn('capitalizeFirstLetter'), 'Utils$1.capitalizeFirstLetter = capitalizeFirstLetter;',
    section('var html$p;', 'var elems$1;'),
    section('var listener$j = Subscribe$2();', 'var _webos = null;'),
    fn('play$1'), fn('loaded$4'), fn('convertToArray'),
    fn('createParser'), fn('setupAudioTracks$1'), fn('audioTracks$1'), fn('setupAudioTracks'),
    section('var VIDEO_CODECS =', 'var HLS_CODECS ='),
    fn('capsValue'), fn('gstVideoCodec'), fn('gstAudioCodec'), fn('parseGst'),
    section('var EXTERNAL_BASE = 1000;', 'var SOFT_DRIFT = 0.08;'),
    fn('externalItem'),
    'Select.init(); Option.init(); GstAudio.init();'
  ].join('\n'), context, {filename: 'audio-menu-from-app.min.js'});
  return {
    context, hls, dash, rows, routes, requests, playerEvents, manifestEvents,
    open() { controls.get('tracks').enter(); return rows.map(row => row.find('.selectbox-item__title').readText()); },
    close() { context.Select.hide(); focused = 'player_panel'; },
    focus: () => focused,
    selected: () => rows.map(row => row.hasClass('selected'))
  };
}

const technical = {language: 'ru', extra: {channels: 2, fourCC: 'EAC3'}};

test('the audio menu distinguishes studios and falls back for empty or generic fields', () => {
  const m = menu();
  m.context.Option.setTracks([
    {...technical, label: ' HDrezka Studio '},
    {...technical, name: 'LostFilm'},
    {...technical},
    {...technical, title: '  ', label: '\t'},
    {...technical, label: 'SoundHandler', name: 'Audio Track 5'},
    {...technical, label: 'rus', name: 'Default'},
    {...technical, label: ['Studio'], name: {toString: null}, title: true},
    {...technical, label: '2x2'}
  ]);
  assert.deepEqual(m.open(), [
    '1 / HDrezka Studio', '2 / LostFilm', '3 / ru / 2 Ch / EAC3', '4 / ru / 2 Ch / EAC3',
    '5 / ru / 2 Ch / EAC3', '6 / ru / 2 Ch / EAC3', '7 / ru / 2 Ch / EAC3', '8 / 2x2'
  ]);
});

test('translations take priority and missing studio names use playback metadata', () => {
  const m = menu();
  m.context.Option.setTracks([
    {...technical, label: 'Original label'},
    {...technical, name: 'Original name', ignore_translate: true},
    {...technical, label: 'No translation'},
    {...technical, label: 'Original fourth label'},
    {...technical}
  ]);
  m.context.Option.setTranslates({tracks: [
    {language: 'en', title: 'Translated studio'},
    {name: 'Ignored translation'},
    null,
    {language: 'en', label: 'Default'},
    {language: 'en', extra: {channels: 6, fourCC: 'AAC'}}
  ]});
  assert.deepEqual(m.open(), [
    '1 / Translated studio', '2 / Original name', '3 / No translation',
    '4 / Original fourth label', '5 / en / 6 Ch / AAC'
  ]);
});

test('FFprobe uses a valid title before a handler and ignores invalid titles', () => {
  const m = menu({language: 'ru'});
  const audio = tags => ({codec_type: 'audio', channels: 2, codec_name: 'eac3', tags: {language: 'rus', ...tags}});
  m.context.play$1({ffprobe: [
    {codec_type: 'video', tags: {title: 'Video'}},
    audio({TITLE: 'Title Studio', HANDLER_NAME: 'Handler Studio'}),
    audio({title: '   ', handler_name: 'Blank Title Studio'}),
    audio({title: 'SoundHandler', handler_name: 'Generic Title Studio'}),
    audio({title: {unexpected: true}, handler_name: 'Malformed Title Studio'}),
    audio({title: 'Russian', handler_name: 'Language Title Studio'}),
    audio({title: 'Русский', handler_name: 'Localized Title Studio'}),
    audio({title: 'AudioHandler', handler_name: 'SoundHandler'})
  ]});
  m.context._video.audioTracks = Array.from({length: 7}, () => ({}));
  m.context.loaded$4();
  assert.deepEqual(m.open(), [
    '1 / Title Studio', '2 / Blank Title Studio', '3 / Generic Title Studio',
    '4 / Malformed Title Studio', '5 / Language Title Studio', '6 / Localized Title Studio', '7 / rus / 2 Ch / eac3'
  ]);
});

test('HLS, DASH, and native tracks retain source priority', () => {
  const m = menu();
  const native = {length: 1, 0: {...technical, label: 'Native Studio'}};
  const dashTrack = () => ({lang: 'ru', labels: [null, {lang: 'ru', text: 'ru'}, {lang: 'ru', text: 'DASH Studio'}]});
  m.context._video.audioTracks = native;
  m.dash.tracks = [dashTrack()];
  m.hls.audioTracks = [{id: 0, lang: 'ru', name: 'HLS Studio'}];

  m.context.loaded$4();
  assert.deepEqual(m.open(), ['1 / HLS Studio']);
  m.close();
  m.hls.audioTracks = [{id: 0, lang: 'ru', name: 'Audio 1'}];
  m.dash.tracks = [dashTrack()];
  m.context.loaded$4();
  assert.deepEqual(m.open(), ['1 / ru']);
  m.close();
  m.hls.audioTracks = [];
  m.dash.tracks = [dashTrack()];
  m.context.loaded$4();
  assert.deepEqual(m.open(), ['1 / DASH Studio']);
  m.rows[0].enter();
  assert.equal(m.dash.current, m.dash.tracks[0]);
  m.dash.tracks = [];
  m.context.loaded$4();
  assert.deepEqual(m.open(), ['1 / Native Studio']);
});

test('HLS manifest translations fill missing details from native tracks', () => {
  const m = menu();
  m.hls.audioTracks = [
    {id: 0, name: 'Audio 1'},
    {id: 1, lang: 'en', name: 'Default'},
    {id: 2, lang: 'ru', name: 'Studio Name'}
  ];
  m.context._video.audioTracks = [technical, {language: 'ru', extra: {channels: 6, fourCC: 'AAC'}}, technical];
  m.context._hls = null;
  m.context.createParser('http://server/test.m3u8', {}, {translate: m.context.Option.updateTranslate, load() {}});
  m.manifestEvents.get('manifest')();
  m.context.loaded$4();
  assert.deepEqual(m.open(), ['1 / ru / 2 Ch / EAC3', '2 / en / 6 Ch / AAC', '3 / Studio Name']);
});

test('audio translations retain the technical fields they supply', () => {
  const m = menu();
  m.context.Option.setTracks([technical, technical, technical]);
  m.context.Option.setTranslates({tracks: [
    {language: 'en', extra: {channels: 6, fourCC: ' '}},
    {extra: {channels: 0, fourCC: 'AAC'}},
    {name: 'ru'}
  ]});
  assert.deepEqual(m.open(), ['1 / en / 6 Ch / EAC3', '2 / ru / 2 Ch / AAC', '3 / ru / 2 Ch / EAC3']);
});

test('GStreamer uses the probe title or technical details in stream order', () => {
  const m = menu();
  const data = {url: 'http://server/gst/hash/play?audio=1', torrent_hash: 'hash'};
  const track = Title => ({Type: 'Audio', Language: 'rus', Title, CapsName: 'audio/mpeg',
    Codec: 'audio/mpeg, mpegversion=(int)4', Channels: 6, Rate: 48000});

  m.playerEvents.get('start')(data);
  m.requests.get('http://server/gst/hash/probe?index=1')({Tracks: [
    {Type: 'Video', CapsName: 'video/x-h264'},
    track('Studio One'), track('Audio Track 2'), track({title: 'Invalid'}), track('Studio Four')
  ]});
  m.requests.get('http://server/audio/hash/1')([
    {lang: 'rus', title: 'Default.mka', name: 'External Studio.mka', format: 'eac3'},
    {lang: 'rus', name: 'Audio Track 2.mka ', format: 'aac'}
  ]);
  assert.deepEqual(m.open(), [
    '1 / Studio One', '2 / Russian / AAC · 5.1 · 48 kHz',
    '3 / Russian / AAC · 5.1 · 48 kHz', '4 / Studio Four', '5 / [ext] External Studio',
    '6 / Russian / [ext] / AAC'
  ]);
  assert.deepEqual(m.selected(), [false, true, false, false, false, false]);
  m.rows[3].enter();
  assert.deepEqual(m.routes, ['http://server/gst/hash/play?audio=3']);
  assert.equal(m.focus(), 'player_panel');
  assert.equal(m.open()[3], '4 / Studio Four');
  assert.deepEqual(m.selected(), [false, false, false, true, false, false]);
});

test('the audio menu renders literal text and keeps track identity on reopen', () => {
  const m = menu();
  const calls = [];
  const studio = '<img src=x onerror=alert(1)> &amp; & {subtitle} {@test} #{player_unknown} $&';
  const tracks = [
    {...technical, label: studio, title: 'Source title', separator: true, selected: true, enabled: true},
    {...technical, label: 'Second & Studio', selected: false, enabled: false},
    m.context.externalItem({name: 'External Studio.mka', format: 'eac3'}, 'http://server'),
    {...technical, name: 'Custom', onSelect: track => calls.push(track)}
  ];
  const expected = ['1 / ' + studio, '2 / Second & Studio', '3 / [ext] External Studio', '4 / Custom'];
  m.context.Option.setTracks(tracks);
  assert.deepEqual(m.open(), expected);
  assert.doesNotMatch(m.rows[0].markup, /<img|&amp;|Substituted/);
  assert.deepEqual(m.selected(), [true, false, false, false]);
  m.rows[1].enter();
  assert.equal(tracks[0].enabled, false);
  assert.equal(tracks[1].enabled, true);
  assert.deepEqual(m.open(), expected);
  assert.deepEqual(m.selected(), [false, true, false, false]);
  m.rows[3].enter();
  assert.deepEqual(calls, [tracks[3]]);
  assert.equal(tracks[0].title, 'Source title');
});
