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

function menu({language = 'en', files = {}} = {}) {
  const requests = new Map();
  const rangeRequests = [];
  const failures = new Map();
  const controls = new Map();
  const playerEvents = new Map();
  const manifestEvents = new Map();
  const rows = [];
  const body = node();
  const routes = [];
  const selections = [];
  const avplay = {
    setListener() {},
    setSelectTrack: (kind, index) => selections.push([kind, index]),
    getTotalTrackInfo: () => avplay.tracks
  };
  let playdata;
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
      if (markup.includes('application/avplayer')) return {0: {}, width() {}, height() {}};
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
      this.silent = (url, ready, fail) => {
        requests.set(url, ready);
        failures.set(url, fail);
      };
    },
    XMLHttpRequest: function () {
      this.open = (method, url) => { this.url = url; };
      this.setRequestHeader = (name, value) => { assert.equal(name, 'Range'); this.range = value; };
      this.getResponseHeader = () => this.contentRange;
      this.abort = () => {
        this.aborted = true;
        this.onabort();
      };
      this.send = () => {
        rangeRequests.push(this);
        this.reply = ({ignoreRange = false} = {}) => {
          const file = files[this.url];
          const [, start, end] = /^bytes=(\d+)-(\d+)$/.exec(this.range).map(Number);
          const bytes = file?.subarray(start, end + 1);
          this.status = ignoreRange ? 200 : bytes?.length ? 206 : 416;
          if (bytes?.length) this.contentRange = 'bytes ' + start + '-' + (start + bytes.length - 1) + '/' + file.length;
          this.readyState = 2;
          this.onreadystatechange();
          if (this.aborted || !bytes) return;
          this.response = Uint8Array.from(bytes).buffer;
          this.onload();
        };
      };
    },
    Subscribe$2: () => ({send() {}, follow() {}}),
    Lang: {translate: (key, code = language) => ({player_unknown: 'Unknown',
      filter_lang_ru: code === 'ru' ? 'Русский' : 'Russian', filter_lang_en: code === 'ru' ? 'Английский' : 'English'})[key] || key},
    Arrays: {isArray: Array.isArray},
    Utils$1: {checkEmptyUrl: url => url},
    Storage: {get: key => ({torrserver_url: 'http://server', torrserver_url_two: 'http://backup/ts'})[key]},
    torrserverScope() {},
    svtlv_torrserver_generation: 1,
    Controller: {
      enabled: () => ({name: focused}),
      toggle: name => { focused = name; },
      add() {}, windowOpen() {}, windowClose() {}
    },
    Activity: {mixState() {}},
    window: {innerWidth: 1920},
    Platform: {is: () => false},
    webapis: {avplay},
    document: {},
    whenRestored: callback => callback(),
    lifecycle: () => ({blocked: () => false}),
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
    start$6: data => { playdata = data; context.Option.setTranslates(data.translate || {}); },
    Player: {playdata: () => playdata, listener: {follow: (event, callback) => playerEvents.set(event, callback)}},
    loader() {}, create$8() {}, load$4() {},
    Tube: {verify: () => false},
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
    fn('get$h'), 'var Template = {get: get$h};',
    fn('capitalizeFirstLetter'), 'Utils$1.capitalizeFirstLetter = capitalizeFirstLetter;',
    section('var html$p;', 'var elems$1;'),
    section('var listener$k = Subscribe$2();', 'var _webos = null;'),
    fn('supported$1'), 'var TsStream = {supported: supported$1};',
    fn('AVPlay$1'), fn('play$1'), fn('url$2'), fn('loaded$4'), fn('convertToArray'),
    fn('createParser'), fn('setupAudioTracks$1'), fn('audioTracks$1'), fn('setupAudioTracks'),
    section('var VIDEO_CODECS =', 'var HLS_CODECS ='),
    fn('capsValue'), fn('gstVideoCodec'), fn('gstAudioCodec'), fn('parseGst'),
    section('var EXTERNAL_BASE = 1000;', 'var SOFT_DRIFT = 0.08;'),
    fn('externalItem'),
    'Select.init(); Option.init(); GstAudio.init();'
  ].join('\n'), context, {filename: 'audio-menu-from-app.min.js'});
  return {
    context, hls, dash, rows, routes, requests, failures, rangeRequests, playerEvents, manifestEvents, selections,
    avplayTracks(streams) {
      avplay.tracks = streams;
      return context.AVPlay$1(() => {})[0].audioTracks;
    },
    load(data, tracks) {
      context.play$1(data);
      context.url$2(data.url);
      context._video.audioTracks = tracks;
      context.loaded$4();
    },
    open() { controls.get('tracks').enter(); return this.labels(); },
    labels: () => rows.map(row => row.find('.selectbox-item__title').readText()),
    details: () => rows.map(row => row.find('.selectbox-item__subtitle').readText()),
    close() { context.Select.hide(); focused = 'player_panel'; },
    focus: () => focused,
    selected: () => rows.map(row => row.hasClass('selected'))
  };
}

const technical = {language: 'ru', extra: {channels: 2, fourCC: 'EAC3'}};

function mp4Box(type, ...fields) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(8 + fields.reduce((size, field) => size + field.length, 0));
  head.write(type, 4, 'ascii');
  return Buffer.concat([head, ...fields]);
}

function mp4Audio(id, title) {
  const track = Buffer.alloc(16);
  track.writeUInt32BE(id, 12);
  const handler = Buffer.alloc(24);
  handler.write('soun', 8);
  const media = Buffer.alloc(22);
  media.writeUInt16BE(18 << 10 | 21 << 5 | 19, 20); // rus
  return mp4Box('trak', mp4Box('tkhd', track), mp4Box('mdia',
    mp4Box('hdlr', handler, Buffer.from(title + '\0')),
    mp4Box('mdhd', media)));
}

function ebml(id, ...fields) {
  const size = fields.reduce((length, field) => length + field.length, 0);
  let width = 1;
  while (size >= 2 ** (7 * width) - 1) width++;
  const length = Buffer.alloc(width);
  length.writeUIntBE(size + 2 ** (7 * width), 0, width);
  return Buffer.concat([Buffer.from(id, 'hex'), length, ...fields]);
}

const uid = Buffer.from('8877665544332211', 'hex');
const text = value => Buffer.from(value);
function mkvAudio(id, language, title, trackUid) {
  return ebml('ae', ebml('83', Buffer.from([2])), ebml('d7', Buffer.from([id])),
    ebml('73c5', trackUid), ebml('22b59c', text(language)),
    ebml('536e', text(title)), ebml('86', text('A_AC3')), ebml('e1', ebml('9f', Buffer.from([2]))));
}

function mkvFile() {
  const first = mkvAudio(7, 'rus', 'First title', uid);
  const second = mkvAudio(8, 'eng', 'Second title', Buffer.from([8]));
  const tracks = ebml('1654ae6b', first, second);
  const cluster = ebml('1f43b675', Buffer.alloc(1024 * 1024));
  const tags = ebml('1254c367', ebml('7373', ebml('63c0', ebml('63c5', uid)),
    ebml('67c8', ebml('45a3', text('TITLE')), ebml('4487', text('Русская студия')))));
  const tagsAt = Buffer.alloc(4);
  const seek = ebml('114d9b74', ebml('4dbb', ebml('53ab', Buffer.from('1254c367', 'hex')), ebml('53ac', tagsAt)));
  tagsAt.writeUInt32BE(seek.length + tracks.length + cluster.length);
  tagsAt.copy(seek, seek.length - tagsAt.length);
  return Buffer.concat([ebml('1a45dfa3'), ebml('18538067', seek, tracks, cluster, tags)]);
}

const unnamed = () => ({language: 'ru', extra: {channels: '2', fourCC: 'AC3'}});
const directTorrent = {url: 'http://backup/ts/stream/movie.mkv?link=hash&index=2&play', torrent_hash: 'hash'};
const audioStream = (index, title) => ({index, codec_type: 'audio', codec_name: 'ac3', channels: 2, tags: {language: 'rus', title}});

test('a TorrServer title lookup uses the playing file and updates the open menu in place', () => {
  const m = menu();
  const [first, second] = m.avplayTracks([
    {type: 'VIDEO', index: 0},
    {type: 'AUDIO', index: 1, extra_info: JSON.stringify({language: 'ru', channels: '2', fourCC: 'AC3'})},
    {type: 'AUDIO', index: 2, extra_info: JSON.stringify({language: 'ru', channels: '2', fourCC: 'AC3'})}
  ]);
  first.selected = true;
  const external = m.context.externalItem({title: 'Extra.mka', format: 'aac'}, 'http://server');
  m.load({...directTorrent}, [first, second, external]);
  assert.equal(m.requests.size, 0);
  assert.deepEqual(m.open(), ['1. Russian', '2. Russian', '3. Extra']);
  assert.deepEqual(m.details(), ['Dolby Digital · 2 Ch', 'Dolby Digital · 2 Ch', 'AAC · [ext]']);

  const response = m.requests.get('http://backup/ts/ffp/hash/2');
  response({streams: [{index: 0, codec_type: 'video'}, audioStream(1, 'Studio One'), audioStream(2, 'Studio Two'),
    {index: 3, codec_type: 'attachment'}]});
  assert.deepEqual(m.labels(), ['1. Studio One', '2. Studio Two', '3. Extra']);
  assert.deepEqual(m.details(), ['Russian · Dolby Digital · 2 Ch', 'Russian · Dolby Digital · 2 Ch', 'AAC · [ext]']);
  assert.deepEqual(m.selected(), [true, false, false]);
  m.rows[1].enter();
  assert.deepEqual(m.selections, [['AUDIO', 2]]);
  assert.equal(m.open()[1], '2. Studio Two');
  assert.equal(m.requests.size, 1);
});

test('a direct MKV uses file titles without TorrServer and matches tracks that the player reorders', () => {
  const url = 'https://media.example/movie.mkv';
  const m = menu({files: {[url]: mkvFile()}});
  m.load({url}, [{...unnamed(), language: 'en'}, unnamed()]);
  assert.deepEqual(m.open(), ['1. English', '2. Russian']);
  assert.equal(m.requests.size, 0);
  m.rangeRequests[0].reply();
  assert.equal(m.rangeRequests.length, 2);
  m.rangeRequests[1].reply();
  assert.deepEqual(m.labels(), ['1. Second title', '2. Русская студия']);
  assert.deepEqual(m.details(), ['English · Dolby Digital · 2 Ch', 'Russian · Dolby Digital · 2 Ch']);
});

test('a direct MP4 skips the media payload and matches identical tracks by their in-band IDs', () => {
  const url = 'https://media.example/movie.mp4';
  const prefix = Buffer.concat([mp4Box('ftyp'), mp4Box('mdat', Buffer.alloc(1024 * 1024))]);
  const mp4 = Buffer.concat([prefix, mp4Box('moov', mp4Audio(7, 'Studio One'), mp4Audio(8, 'Studio Two'))]);
  const m = menu({files: {[url]: mp4}});
  m.load({url}, [{...unnamed(), kind: 'translation', id: '8'}, {...unnamed(), kind: 'main', id: '7'}]);
  m.open();
  m.rangeRequests[0].reply();
  assert.equal(m.rangeRequests[1].range.split('-')[0], 'bytes=' + prefix.length);
  m.rangeRequests[1].reply();
  assert.deepEqual(m.labels(), ['1. Studio Two', '2. Studio One']);
});

test('an ambiguous or incompatible probe keeps the native labels', () => {
  const m = menu();
  m.load({...directTorrent}, [unnamed(), unnamed()]);
  m.open();
  m.requests.get('http://backup/ts/ffp/hash/2')({streams: [audioStream(1, 'Studio One'), audioStream(2, 'Studio Two')]});
  assert.deepEqual(m.labels(), ['1. Russian', '2. Russian']);
  assert.deepEqual(m.details(), ['Dolby Digital · 2 Ch', 'Dolby Digital · 2 Ch']);
});

test('a server that ignores the range keeps the fallback and does not download the file', () => {
  const url = 'https://media.example/movie.mkv';
  const m = menu({files: {[url]: mkvFile()}});
  m.load({url}, [unnamed()]);
  m.open();
  m.rangeRequests[0].reply({ignoreRange: true});
  assert.equal(m.rangeRequests[0].aborted, true);
  assert.deepEqual(m.labels(), ['1. Russian']);
  assert.deepEqual(m.details(), ['Dolby Digital · 2 Ch']);
  m.close();
  m.open();
  assert.equal(m.rangeRequests.length, 1);
});

test('an unavailable TorrServer probe can read titles from the stream itself', () => {
  const m = menu({files: {[directTorrent.url]: mkvFile()}});
  m.load({...directTorrent}, [{...unnamed(), language: 'en'}, unnamed()]);
  m.open();
  m.failures.get('http://backup/ts/ffp/hash/2')();
  m.rangeRequests[0].reply();
  m.rangeRequests[1].reply();
  assert.deepEqual(m.labels(), ['1. Second title', '2. Русская студия']);
});

test('source replacement aborts a file read and discards a delayed TorrServer response', () => {
  const m = menu();
  m.load({...directTorrent}, [unnamed()]);
  m.open();
  const retired = m.requests.get('http://backup/ts/ffp/hash/2');
  m.close();
  m.load({url: 'https://media.example/movie.mkv'}, [unnamed()]);
  m.open();
  retired({streams: [audioStream(0, 'Previous movie')]});
  assert.deepEqual(m.labels(), ['1. Russian']);
  m.context.Option.destroy();
  assert.equal(m.rangeRequests[0].aborted, true);
});

test('native and plugin titles with codec details bypass the file probe', () => {
  const m = menu();
  m.load({url: 'https://media.example/movie.mkv', translate: {tracks: [null, {name: 'Plugin Studio'}]}},
    [{extra: {title: 'Native Studio', fourCC: 'ac3'}}, unnamed()]);
  assert.deepEqual(m.open(), ['1. Native Studio', '2. Plugin Studio']);
  assert.deepEqual(m.details(), ['Dolby Digital', 'Russian · Dolby Digital · 2 Ch']);
  assert.equal(m.requests.size + m.rangeRequests.length, 0);
});

test('a named track can fill in a missing codec and channels while the menu is open', () => {
  const url = 'https://media.example/movie.mkv';
  const m = menu({files: {[url]: mkvFile()}});
  m.load({url}, [{label: 'HDrezka Studio', id: '7', kind: 'main'}]);
  assert.deepEqual(m.open(), ['1. HDrezka Studio']);
  const row = m.rows[0];
  assert.equal(row.find('.selectbox-item__subtitle').hasClass('hide'), true);
  m.rangeRequests[0].reply();
  m.rangeRequests[1].reply();
  assert.equal(m.rows[0], row);
  assert.deepEqual(m.labels(), ['1. HDrezka Studio']);
  assert.deepEqual(m.details(), ['Russian · Dolby Digital · 2 Ch']);
  assert.equal(row.find('.selectbox-item__subtitle').hasClass('hide'), false);
});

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
    '1. HDrezka Studio', '2. LostFilm', '3. Russian', '4. Russian', '5. Russian', '6. Russian', '7. Russian', '8. 2x2'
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
    '1. Translated studio', '2. Original name', '3. No translation', '4. Original fourth label', '5. English'
  ]);
  assert.deepEqual(m.details(), ['English · Dolby Digital+ · 2 Ch', 'Russian · Dolby Digital+ · 2 Ch',
    'Russian · Dolby Digital+ · 2 Ch', 'English · Dolby Digital+ · 2 Ch', 'AAC · 6 Ch']);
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
    '1. Title Studio', '2. Blank Title Studio', '3. Generic Title Studio',
    '4. Malformed Title Studio', '5. Language Title Studio', '6. Localized Title Studio', '7. Русский'
  ]);
  assert.equal(m.details()[0], 'Русский · Dolby Digital+ · 2 Ch');
  assert.equal(m.details()[6], 'Dolby Digital+ · 2 Ch');
});

test('HLS, DASH, and native tracks retain source priority', () => {
  const m = menu();
  const native = {length: 1, 0: {...technical, label: 'Native Studio'}};
  const dashTrack = () => ({lang: 'ru', labels: [null, {lang: 'ru', text: 'ru'}, {lang: 'ru', text: 'DASH Studio'}]});
  m.context._video.audioTracks = native;
  m.dash.tracks = [dashTrack()];
  m.hls.audioTracks = [{id: 0, lang: 'ru', name: 'HLS Studio', audioCodec: 'mp4a.40.2'}];

  m.context.loaded$4();
  assert.deepEqual(m.open(), ['1. HLS Studio']);
  assert.deepEqual(m.details(), ['Russian · AAC-LC']);
  m.close();
  m.hls.audioTracks = [{id: 0, lang: 'ru', name: 'Audio 1'}];
  m.dash.tracks = [dashTrack()];
  m.context.loaded$4();
  assert.deepEqual(m.open(), ['1. Russian']);
  m.close();
  m.hls.audioTracks = [];
  m.dash.tracks = [dashTrack()];
  m.context.loaded$4();
  assert.deepEqual(m.open(), ['1. DASH Studio']);
  m.rows[0].enter();
  assert.equal(m.dash.current, m.dash.tracks[0]);
  m.dash.tracks = [];
  m.context.loaded$4();
  assert.deepEqual(m.open(), ['1. Native Studio']);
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
  assert.deepEqual(m.open(), ['1. Russian', '2. English', '3. Studio Name']);
  assert.deepEqual(m.details(), ['Dolby Digital+ · 2 Ch', 'AAC · 6 Ch', 'Russian · Dolby Digital+ · 2 Ch']);
});

test('audio translations retain the technical fields they supply', () => {
  const m = menu();
  m.context.Option.setTracks([technical, technical, technical]);
  m.context.Option.setTranslates({tracks: [
    {language: 'en', extra: {channels: 6, fourCC: ' '}},
    {extra: {channels: 0, fourCC: 'AAC'}},
    {name: 'ru'}
  ]});
  assert.deepEqual(m.open(), ['1. English', '2. Russian', '3. Russian']);
  assert.deepEqual(m.details(), ['Dolby Digital+ · 6 Ch', 'AAC · 2 Ch', 'Dolby Digital+ · 2 Ch']);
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
  assert.deepEqual(m.open(), ['1. Studio One', '2. Russian', '3. Russian', '4. Studio Four', '5. External Studio', '6. Russian']);
  assert.deepEqual(m.details(), ['Russian · AAC · 5.1 · 48 kHz', 'AAC · 5.1 · 48 kHz', 'AAC · 5.1 · 48 kHz',
    'Russian · AAC · 5.1 · 48 kHz', 'Russian · Dolby Digital+ · [ext]', 'AAC · [ext]']);
  assert.deepEqual(m.selected(), [false, true, false, false, false, false]);
  m.rows[3].enter();
  assert.deepEqual(m.routes, ['http://server/gst/hash/play?audio=3']);
  assert.equal(m.focus(), 'player_panel');
  assert.equal(m.open()[3], '4. Studio Four');
  assert.deepEqual(m.selected(), [false, false, false, true, false, false]);
});

test('the audio menu renders literal text and keeps track identity on reopen', () => {
  const m = menu();
  const calls = [];
  const studio = '<img src=x onerror=alert(1)> &amp; & {subtitle} {@test} #{player_unknown} $&';
  const tracks = [
    {...technical, label: studio, subtitle: studio, title: 'Source title', separator: true, selected: true, enabled: true},
    {...technical, label: 'Second & Studio', selected: false, enabled: false},
    m.context.externalItem({name: 'External Studio.mka', format: 'eac3'}, 'http://server'),
    {...technical, name: 'Custom', onSelect: track => calls.push(track)}
  ];
  const expected = ['1. ' + studio, '2. Second & Studio', '3. External Studio', '4. Custom'];
  m.context.Option.setTracks(tracks);
  assert.deepEqual(m.open(), expected);
  assert.equal(m.details()[0], 'Russian · Dolby Digital+ · 2 Ch · ' + studio);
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
