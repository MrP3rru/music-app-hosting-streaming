import { useEffect, useMemo, useRef, useState, startTransition, memo, useCallback } from 'react'
import { createPortal } from 'react-dom'
import ReactPlayer from 'react-player'
import HlsVideo from 'hls-video-element/react'
import AudioMotionAnalyzer from 'audiomotion-analyzer'
import ElectricBorder from './ElectricBorder'
import { useListenTogether } from './useListenTogether'
import { soundJoin, soundLeave, soundPermission, soundSessionEnd, soundSwitchRadio, soundSwitchPlayer, soundStartup, soundStop, soundCreateSession, soundChatMsg, setUiVolume } from './sounds'
import UpdateModal from './UpdateModal'
import VersionPopup from './VersionPopup'
import { ref, onValue, push, set, remove, onDisconnect, serverTimestamp } from 'firebase/database'
import { db } from './firebase'
import { GameLobby } from './GameLobby'
import { MonopolyGame } from './MonopolyGame'
import { LyricsOverlay } from './LyricsOverlay'
import DevDiagnosticsOverlay from './DevDiagnosticsOverlay'
import TvCastPanel from './TvCastPanel'
import './App.css'

const genres = [
  {
    id: 'pl-hiphop',
    label: 'Polski hip-hop',
    preferredCountryCodes: ['PL'],
    radioQueries: [
      { countrycode: 'PL', tagList: 'hip-hop,rap' },
      { countrycode: 'PL', tagList: 'rap' },
      { countrycode: 'PL', tagList: 'hip hop' },
      { tagList: 'hip-hop,rap' },
      { name: 'hip hop' },
      { countrycode: 'PL', tagList: 'urban,rap' },
    ],
    seedQuery: 'polski hip hop official audio',
  },
  {
    id: 'usa-rap',
    label: 'Rap USA',
    preferredCountryCodes: ['US'],
    radioQueries: [
      { countrycode: 'US', tagList: 'hip-hop,rap,urban' },
      { countrycode: 'US', tagList: 'rap' },
      { countrycode: 'US', tagList: 'hip-hop' },
      { tagList: 'hip-hop,rap,urban' },
      { name: 'hip hop' },
      { countrycode: 'US', tagList: 'urban' },
    ],
    seedQuery: 'usa rap official audio',
  },
  {
    id: 'trap',
    label: 'Trap',
    radioQueries: [
      { tagList: 'trap,hip-hop,rap' },
      { tagList: 'trap,rap' },
      { tagList: 'trap' },
      { name: 'trap' },
      { tagList: 'hip-hop,rap' },
      { tagList: 'trap,electronic' },
    ],
    seedQuery: 'trap official audio',
  },
  {
    id: 'oldschool',
    label: 'Oldschool',
    radioQueries: [
      { tagList: 'old school hip hop,hip-hop,rap' },
      { tagList: 'oldschool,rap' },
      { name: 'old school' },
      { tagList: 'hip-hop,rap,funk' },
      { tagList: 'old school' },
      { tagList: '90s,hip-hop' },
    ],
    seedQuery: 'old school hip hop official audio',
  },
  {
    id: 'angielski-hiphop',
    label: 'Angielski hip-hop',
    preferredCountryCodes: ['GB', 'US'],
    radioQueries: [
      { countrycode: 'GB', tagList: 'hip-hop,rap,grime' },
      { countrycode: 'GB', tagList: 'hip-hop,rap' },
      { tagList: 'grime,uk,hip-hop' },
      { name: 'uk hip hop' },
      { tagList: 'british hip hop' },
      { countrycode: 'GB', tagList: 'rap' },
    ],
    seedQuery: 'uk hip hop official audio',
  },
  {
    id: 'techno',
    label: 'Techno',
    radioQueries: [
      { tagList: 'techno,electronic' },
      { tagList: 'techno' },
      { tagList: 'techno,house,dance' },
      { name: 'techno' },
      { tagList: 'industrial,techno' },
      { tagList: 'electronic,techno' },
    ],
    seedQuery: 'techno electronic official audio',
  },
  {
    id: 'dance',
    label: 'Dance/Electro',
    radioQueries: [
      { tagList: 'dance,electronic,house' },
      { tagList: 'dance' },
      { tagList: 'edm,electronic' },
      { name: 'dance' },
      { tagList: 'house,electronic' },
      { tagList: 'ibiza,dance' },
    ],
    seedQuery: 'dance electronic official audio',
  },
  {
    id: 'all',
    label: 'Wszystkie',
    radioQueries: [
      { countrycode: 'PL' },
      { countrycode: 'PL', tagList: 'pop,rap,hip-hop' },
      { tagList: 'hip-hop,rap' },
      { tagList: 'pop' },
      { tagList: 'dance,electronic' },
      { tagList: 'rock' },
      { name: 'radio' },
      { language: 'polish' },
      { language: 'english' },
    ],
    seedQuery: 'worldwide top songs official audio',
  },
]


const radioApiBases = [
  'https://de1.api.radio-browser.info',
  'https://fr1.api.radio-browser.info',
  'https://nl1.api.radio-browser.info',
]//zmianiam2

const radioSearchEndpoint = '/json/stations/search'

function sanitizeRuntimeUrl(url) {
  if (!url || typeof url !== 'string') return ''

  try {
    const base = typeof window !== 'undefined' ? window.location.href : 'https://example.invalid/'
    const parsed = new URL(url, base)
    if (!/^https?:$/i.test(parsed.protocol)) return ''
    if (typeof window !== 'undefined' && window.location.protocol === 'https:' && parsed.protocol !== 'https:') {
      return ''
    }
    return parsed.toString()
  } catch {
    return ''
  }
}

// Ręcznie zweryfikowane polskie stacje z działającymi streamami
function _pl(id, name, tags, bitrate, urls, favicon = '', homepage = '', votes = 5000) {
  const streamCandidates = urls.map(sanitizeRuntimeUrl).filter(Boolean)
  return {
    id: `curated-${id}`,
    name,
    countryCode: 'PL',
    country: 'Poland',
    codec: 'MP3',
    bitrate,
    tags,
    favicon: sanitizeRuntimeUrl(favicon),
    homepage: sanitizeRuntimeUrl(homepage),
    votes,
    lastSong: '',
    streamCandidates,
    url: streamCandidates[0] || '',
  }
}
const CURATED_PL_STATIONS = [
  // --- Główne ---
  _pl('vibefm',    'Vibe FM',                'dance,electronic,hits,polskie', 128, ['https://ic2.smcdn.pl/6490-1.aac','https://ic1.smcdn.pl/6490-1.aac'], 'https://www.vibefm.pl/favicon.ico', 'https://www.vibefm.pl', 10000),
  _pl('rmffm',     'RMF FM',                 'pop,hits,polskie',       128, ['https://rs9-krk2.rmfstream.pl/RMFFM48','https://rs6-krk2.rmfstream.pl/RMFFM48','http://188.165.12.72:8000/rmf_fm'], 'https://www.rmf.fm/favicon.ico', 'https://www.rmf.fm', 9999),
  _pl('radiozet',  'Radio ZET',              'pop,hits,polskie',       128, ['https://n-4-6.dcs.redcdn.pl/sc/o2/Eurozet/live/audio.livx','https://n-1-6.dcs.redcdn.pl/sc/o2/Eurozet/live/audio.livx','http://91.121.179.221:8050'], 'https://www.radiozet.pl/favicon.ico', 'https://www.radiozet.pl', 9998),
  _pl('trojka',    'Polskie Radio Trójka',   'polskie,public,rock',    96,  ['https://mp3.polskieradio.pl:8904/','http://stream.polskieradio.pl/program3','https://stream3.polskieradio.pl:8954/'], 'https://www.polskieradio.pl/favicon.ico', 'https://trojka.polskieradio.pl', 9000),
  _pl('jedynka',   'Polskie Radio Jedynka',  'polskie,public,news',    96,  ['https://mp3.polskieradio.pl:8900/','http://stream.polskieradio.pl/program1','https://stream3.polskieradio.pl:8950/'], 'https://www.polskieradio.pl/favicon.ico', 'https://jedynka.polskieradio.pl', 8900),
  _pl('dwojka',    'Polskie Radio Dwójka',   'polskie,public,classical',96, ['https://mp3.polskieradio.pl:8902/','http://stream.polskieradio.pl/program2','https://stream3.polskieradio.pl:8952/'], 'https://www.polskieradio.pl/favicon.ico', 'https://dwojka.polskieradio.pl', 8800),
  _pl('czworka',   'Polskie Radio Czwórka',  'polskie,public,pop',     96,  ['https://mp3.polskieradio.pl:8906/','http://stream.polskieradio.pl/euro','https://stream3.polskieradio.pl:8956/'], 'https://www.polskieradio.pl/favicon.ico', 'https://czworka.polskieradio.pl', 8700),
  _pl('tokfm',     'TOK FM',                 'polskie,news,talk',      128, ['https://radiostream.pl/tuba10-1.mp3'], 'https://www.tokfm.pl/favicon.ico', 'https://www.tokfm.pl', 8500),
  _pl('antyradio', 'Antyradio',              'rock,polskie',           128, ['https://an03.cdn.eurozet.pl/ant-waw.mp3','https://an01.cdn.eurozet.pl/ant-waw.mp3'], 'https://www.antyradio.pl/favicon.ico', 'https://www.antyradio.pl', 8400),
  _pl('maryja',    'Radio Maryja',           'polskie,religious',       48, ['https://usa12.fastcast4u.com/proxy/isnesllc?mp=/1','https://radiomaryja.fastcast4u.com/proxy/radiomaryja'], 'https://www.radiomaryja.pl/favicon.ico', 'https://www.radiomaryja.pl', 8300),
  _pl('voxfm',     'VOX FM',                 'pop,polskie',            128, ['https://rs101-krk2.rmfstream.pl/VOXFM48','https://rs104-krk2.rmfstream.pl/VOXFM48'], '', 'https://www.voxfm.pl', 8200),
  // --- RMF podkanały ---
  _pl('rmfclassic',     'RMF Classic',           'classical,polskie',  48, ['https://rs201-krk-cyfrostat.rmfstream.pl/RMFCLASSIC48','http://188.165.12.72:8000/rmf_classic'], 'https://www.rmfclassic.pl/favicon.ico', 'https://www.rmfclassic.pl', 8600),
  _pl('rmfmaxxx',       'RMF MAXXX',             'dance,polskie',      48, ['https://rs101-krk.rmfstream.pl/RMFMAXXX48','http://188.165.12.72:8000/rmf_club'], 'https://www.rmfmaxxx.pl/favicon.ico', 'https://www.rmfmaxxx.pl', 8100),
  _pl('rmf-hiphop',     'RMF Hip Hop',           'hip-hop,rap',        48, ['http://188.165.12.72:8000/rmf_hip_hop'], '', 'https://www.rmf.fm', 6000),
  _pl('rmf-rock',       'RMF Rock',              'rock',               48, ['http://188.165.12.72:8000/rmf_rock'], '', 'https://www.rmf.fm', 6000),
  _pl('rmf-dance',      'RMF Dance',             'dance,electronic',   48, ['http://188.165.12.72:8000/rmf_dance'], '', 'https://www.rmf.fm', 6000),
  _pl('rmf-80s',        'RMF 80s',               '80s,retro',          48, ['http://188.165.12.72:8000/rmf_80s'], '', 'https://www.rmf.fm', 5800),
  _pl('rmf-90s',        'RMF 90s',               '90s,retro',          48, ['http://188.165.12.72:8000/rmf_90s'], '', 'https://www.rmf.fm', 5800),
  _pl('rmf-gold',       'RMF Gold',              'oldies,polskie',     48, ['http://188.165.12.72:8000/rmf_gold'], '', 'https://www.rmf.fm', 5700),
  _pl('rmf-chillout',   'RMF Chillout',          'chillout,ambient',   48, ['http://188.165.12.72:8000/rmf_chillout'], '', 'https://www.rmf.fm', 5600),
  _pl('rmf-polskie',    'RMF Polskie Przeboje',  'polskie,pop',        48, ['http://188.165.12.72:8000/rmf_polskie_przeboje'], '', 'https://www.rmf.fm', 5500),
  _pl('rmf-reggae',     'RMF Reggae',            'reggae',             48, ['http://188.165.12.72:8000/rmf_reggae'], '', 'https://www.rmf.fm', 5400),
  _pl('rmf-blues',      'RMF Blues',             'blues',              48, ['http://188.165.12.72:8000/rmf_blues'], '', 'https://www.rmf.fm', 5300),
  _pl('rmf-jazz',       'RMF Smooth Jazz',       'jazz',               48, ['http://188.165.12.72:8000/rmf_smooth_jazz'], '', 'https://www.rmf.fm', 5200),
  _pl('rmf-baby',       'RMF Baby',              'dzieci,polskie',     48, ['http://188.165.12.72:8000/rmf_baby'], '', 'https://www.rmf.fm', 5100),
  _pl('rmf-party',      'RMF Party',             'party,dance',        48, ['http://188.165.12.72:8000/rmf_party'], '', 'https://www.rmf.fm', 5000),
  // --- ZET podkanały ---
  _pl('zet-gold',       'Zet Gold',              'oldies,polskie',    128, ['http://zetgold-01.eurozet.pl:8000/'], '', 'https://www.radiozet.pl', 5800),
  _pl('zet-dance',      'Zet Dance',             'dance,electronic',  128, ['http://zetdance-01.eurozet.pl:8000/'], '', 'https://www.radiozet.pl', 5700),
  _pl('zet-rock',       'Zet Rock',              'rock',              128, ['http://zetrock-01.eurozet.pl:8000/'], '', 'https://www.radiozet.pl', 5600),
  _pl('zet-polskie',    'Zet Polskie',           'polskie,pop',       128, ['http://zetpl-02.eurozet.pl:8100/'], '', 'https://www.radiozet.pl', 5500),
  _pl('zet-slow',       'Zet Slow',              'ballads,polskie',   128, ['http://zet-slow-01.eurozet.pl:8200/'], '', 'https://www.radiozet.pl', 5400),
  _pl('zet-party',      'Zet Party',             'party,hits',        128, ['http://zetparty-01.eurozet.pl:8100/'], '', 'https://www.radiozet.pl', 5300),
  _pl('chillizet',      'Chilli ZET',            'pop,hits',          128, ['http://chillizetmp3-05.eurozet.pl:8400/'], '', 'https://www.radiozet.pl', 5200),
  _pl('zet-chopin',     'Zet Chopin',            'classical,chopin',  128, ['http://zetchopin-02.eurozet.pl:8100/'], '', 'https://www.radiozet.pl', 5100),
  _pl('zet-2000',       'Zet 2000',              '2000s,pop',         128, ['http://zet-2000-02.eurozet.pl:8100/'], '', 'https://www.radiozet.pl', 5000),
  _pl('zet-soul',       'Zet Soul',              'soul,rnb',          128, ['http://zetsoul-02.eurozet.pl:8100/'], '', 'https://www.radiozet.pl', 4900),
  _pl('zet-kids',       'Zet Kids',              'dzieci',            128, ['http://zetkids-02.eurozet.pl:8100/'], '', 'https://www.radiozet.pl', 4800),
  // --- Eska ---
  _pl('eskarock',       'Eska Rock',             'rock,polskie',      128, ['http://poznan5.radio.pionier.net.pl:8000/eskarock.mp3'], '', 'https://www.eskarock.pl', 6000),
  // --- Internetowe / niszowe ---
  _pl('radio357',       'Radio 357',             'pop,rock,polskie',  128, ['https://stream.radio357.pl','http://live.r357.eu','http://n16a-eu.rcs.revma.com/an1ugyygzk8uv'], '', 'https://radio357.pl', 9500),
  _pl('meloradio',      'Meloradio',             'pop,ballads',       128, ['https://ml02.cdn.eurozet.pl/mel-wro.mp3','https://ml.cdn.eurozet.pl/mel-net.mp3','https://ml03.cdn.eurozet.pl/mel-poz.mp3'], '', 'https://www.meloradio.pl', 8000),
  _pl('planetafm',      'Planeta FM',            'dance,clubbing',    128, ['http://planetamp3-01.eurozet.pl:8400/'], '', 'https://www.planetafm.pl', 7500),
  _pl('zlotempl',       'Radio Złote Przeboje',  'polskie,oldies',    128, ['http://poznan5-6.radio.pionier.net.pl:8000/tuba9-1.mp3'], '', '', 7000),
  // --- Polskastacja (tematyczne) ---
  _pl('ps-party',       'Polskastacja Party',    'party,dance',       128, ['http://91.121.124.91:8000/ps-party'], '', 'https://www.polskastacja.pl', 6500),
  _pl('ps-clubhits',    'Polskastacja Club Hits','clubbing,dance',    128, ['http://91.121.124.91:8000/ps-clubhits'], '', 'https://www.polskastacja.pl', 6400),
  _pl('ps-house',       'Polskastacja House',    'house,electronic',  128, ['http://91.121.124.91:8000/ps-house'], '', 'https://www.polskastacja.pl', 6300),
  _pl('ps-hiphop',      'Polskastacja Hip Hop',  'hip-hop,rap',       128, ['http://91.121.124.91:8000/ps-hiphop'], '', 'https://www.polskastacja.pl', 6200),
  _pl('ps-rock',        'Polskastacja Rock',     'rock',              128, ['http://91.121.124.91:8000/ps-rock'], '', 'https://www.polskastacja.pl', 6100),
  _pl('ps-polskie',     'Polskastacja Polskie',  'polskie,pop',       128, ['http://91.121.124.91:8000/ps-polskie'], '', 'https://www.polskastacja.pl', 6000),
  _pl('ps-relax',       'Polskastacja Relax',    'chillout,ambient',  128, ['http://91.121.124.91:8000/ps-relax'], '', 'https://www.polskastacja.pl', 5900),
  _pl('ps-decade80',    'Polskastacja Lata 80',  '80s,retro',         128, ['http://91.121.124.91:8000/ps-lata80'], '', 'https://www.polskastacja.pl', 5800),
  _pl('ps-decade90',    'Polskastacja Lata 90',  '90s,retro',         128, ['http://91.121.124.91:8000/ps-lata90'], '', 'https://www.polskastacja.pl', 5700),
  _pl('ps-metal',       'Polskastacja Metal',    'metal,heavy',       128, ['http://91.121.124.91:8000/ps-metal'], '', 'https://www.polskastacja.pl', 5600),
  _pl('ps-jazz',        'Polskastacja Jazz',     'jazz',              128, ['http://91.121.124.91:8000/ps-jazz'], '', 'https://www.polskastacja.pl', 5500),
  _pl('ps-classical',   'Polskastacja Klasyczna','classical',         128, ['http://91.121.124.91:8000/ps-klasyczna'], '', 'https://www.polskastacja.pl', 5400),
  _pl('ps-reggae',      'Polskastacja Reggae',   'reggae',            128, ['http://91.121.124.91:8000/ps-reggae'], '', 'https://www.polskastacja.pl', 5300),
  _pl('ps-disco',       'Polskastacja Disco',    'disco,dance',       128, ['http://91.121.124.91:8000/ps-disco'], '', 'https://www.polskastacja.pl', 5200),
  _pl('ps-discopolo',   'Polskastacja Disco Polo','discopolo,polskie',128, ['http://91.121.124.91:8000/ps-discopolo'], '', 'https://www.polskastacja.pl', 5100),
  // --- Regionalne ---
  _pl('radiokrakow',    'Radio Kraków',          'polskie,regional',   96, ['http://stream4.nadaje.com:9681/radiokrakow-s3'], '', 'https://www.radiokrakow.pl', 5000),
  _pl('radiolodz',      'Radio Łódź',            'polskie,regional',   96, ['https://stream.radiolodz.toya.cloud/RadioLodz-1.mp3'], '', '', 4900),
  _pl('radiogdansk',    'Radio Gdańsk',          'polskie,regional',   96, ['http://stream.task.gda.pl:8443/rg1'], '', '', 4800),
  _pl('radiopoznan',    'Radio Poznań',          'polskie,regional',   96, ['http://stream4.nadaje.com:8579/poznan'], '', '', 4700),
  _pl('radiokampus',    'Radio Kampus',          'polskie,alternative',96, ['http://193.0.98.66:8002/'], '', '', 4600),
  _pl('eska_glowna', 'Radio Eska', 'pop,hits,polskie', 128, ['https://ic2.smcdn.pl/3990-1.aac','https://ic1.smcdn.pl/3990-1.aac'], 'https://www.eska.pl/favicon.ico', '', 9999),
  _pl('eska_impreza', 'Eska IMPREZA', 'dance,electronic,hits', 128, ['https://ic2.smcdn.pl/2180-1.aac','https://ic1.smcdn.pl/2180-1.aac'], '', '', 9999),
  _pl('eska_hits', 'Eska 100% HITS', 'pop,hits', 128, ['https://ic2.smcdn.pl/2110-1.aac','https://ic1.smcdn.pl/2110-1.aac'], '', '', 9999),
  _pl('eska_rock', 'Eska ROCK', 'rock', 128, ['https://ic2.smcdn.pl/5380-1.aac','https://ic1.smcdn.pl/5380-1.aac'], 'https://www.eskarock.pl/favicon.ico', '', 9999),
  _pl('zloteprzeboje', 'Złote Przeboje', 'pop,retro,polskie', 128, ['https://radiostream.pl/tuba9-1.mp3', 'https://radiostream.pl/tuba10-1.mp3'], 'https://zloteprzeboje.pl/favicon.ico', '', 9999),
  _pl('ofm_trap_pl', 'OpenFM TRAP PL', 'hip-hop,rap,trap', 128, ['https://getradio.reconv.pl/openfm?s=trap-pl'], 'https://v.wpimg.pl/NzVkLmpwYRs3CTpeXwxsDnRRbgQZVWJYI0l2T19BfkouRCMdFRkoF3sePAEfFipXNxslQwcHLR44RTwBXxYoGGddKFgUWipPZlphWUZGe1dvXXUMXUAoT2JTLVUVQ3lPMkUmHRdVMw', '', 9999),
  _pl('ofm_hip_hop', 'OpenFM Hip-Hop Klasyk', 'hip-hop,rap', 128, ['https://getradio.reconv.pl/openfm?s=hip-hop-klasyk'], 'https://v.wpimg.pl/YWI4LmpwdjYoVjpeXwx7I2sObgQZVXV1PBZ2T19BaWcxGyMdFRk_OmRBPAEfFj16KEQlQwcHOjMnGjwBX0U4YS9XdF9BWjhiewNhWRJEbXpwDC4PXRE7ZX4GKFURETg1cRomHRdVJA', '', 9999),
  _pl('ofm_impreza', 'OpenFM Impreza', 'dance,electronic,hits', 128, ['https://getradio.reconv.pl/openfm?s=impreza'], 'https://v.wpimg.pl/MTAwLmpwYjUgFTpeXwxvIGNNbgQZVWF2NFV2T19BfWQ5WCMdFRkrOWwCPAEfFil5IAclQwcHLjAvWTwBXxN6bHdHKQtCWn9tdEdhWRZOeXkgESpeXUd5NyVCfl1CQXxkcVkmHRdVMA', '', 9999),
  _pl('ofm_dance', 'OpenFM Dance', 'dance,electronic', 128, ['https://getradio.reconv.pl/openfm?s=dance'], 'https://v.wpimg.pl/Yzk2LmpwdhsKUDpeXwx7DkkIbgQZVXVYHhB2T19BaUoTHSMdFRk_F0ZHPAEfFj1XCkIlQwcHOh4FHDwBX0FrSV1Uew5JWj1CXQZhWRNEP1dSV3kMXRU8Hg4Cf1pHFjpDXRwmHRdVJA', '', 9999),
  _pl('ofm_disco_hity', 'OpenFM Hity Disco Polo', 'dance,electronic', 128, ['https://getradio.reconv.pl/openfm?s=hity-disco-polo'], 'https://v.wpimg.pl/OTY4LmpwYDU4VjpeXwxtIHsObgQZVWN2LBZ2T19Bf2QhGyMdFRkpOXRBPAEfFit5OEQlQwcHLDA3GjwBXxR2ZW4CKVRHWntlOARhWRVDLnk4V3tcXRV-YW1RdF5GRnZiYRomHRdVMg', '', 9999),
  _pl('ofm_praca', 'OpenFM Praca', 'pop,hits', 128, ['https://getradio.reconv.pl/openfm?s=praca'], 'https://v.wpimg.pl/MDljLmpwYiUNCDpeXwxvME5QbgQZVWFmGUh2T19BfXQURSMdFRkrKUEfPAEfFilpDRolQwcHLiACRDwBX0MuJ11eLVhIWilzXV9hWUESdWkNXC4PXRMpIVUIdA5DQX19D0QmHRdVMA', '', 9999),
  _pl('ofm_100_hits', 'OpenFM 100% Hits', 'pop,hits', 128, ['https://getradio.reconv.pl/openfm?s=100-hits'], 'https://v.wpimg.pl/NWZjLmpwYTY7CDpeXwxsI3hQbgQZVWJ1L0h2T19BfmciRSMdFRkoOncfPAEfFip6OxolQwcHLTM0RDwBXxZ_NGxSdF9CWn5mb1thWUlAfno7DHlfXUJ_b2tefw5ATnsxOUQmHRdVMw', '', 9999),
  _pl('ofm_w_domu', 'OpenFM W Domu', 'chillout,pop', 128, ['https://getradio.reconv.pl/openfm?s=w-domu'], 'https://v.wpimg.pl/N2IxLmpwYVMoGjpeXwxsRmtCbgQZVWIQPFp2T19BfgIxVyMdFRkoX2QNPAEfFiofKAglQwcHLVYnVjwBX0IvVHxAeV5BWi1UcU1hWUkSdh9xTXhdXUcvBXBIfV5DQHlQeFYmHRdVMw', '', 9999),
  _pl('ofm_hity_top', 'OpenFM Hity Na Topie', 'pop,hits', 128, ['https://getradio.reconv.pl/openfm?s=hity-na-topie'], 'https://v.wpimg.pl/YzYwLmpwdhs4FTpeXwx7DntNbgQZVXVYLFV2T19BaUohWCMdFRk_F3QCPAEfFj1XOAclQwcHOh43WTwBX0ZqHmkRel8UWmpMO0RhWRNGbVc7FXpbXU9uSm4Te1xGEzpMaVkmHRdVJA', '', 9999),
  _pl('ofm_disco', 'OpenFM Disco Polo', 'dance,electronic', 128, ['https://getradio.reconv.pl/openfm?s=disco-polo'], 'https://v.wpimg.pl/ZmNlLmpwdQwvDjpeXwx4GWxWbgQZVXZPO052T19Bal02QyMdFRk8AGMZPAEfFj5ALxwlQwcHOQkgQjwBX0Y4CHhbLwsVWj5ZfQ1hWRQWb0B2X3gLXU4_DnpVLQgVQDwOK0ImHRdVJw', '', 9999),
  _pl('ofm_tylko_pl', 'OpenFM Tylko Polskie Przeboje', 'pop,polskie', 128, ['https://getradio.reconv.pl/openfm?s=tylko-polskie-przeboje'], 'https://v.wpimg.pl/NDE0LmpwYSUkUjpeXwxsMGcKbgQZVWJmMBJ2T19BfnQ9HyMdFRkoKWhFPAEfFippJEAlQwcHLSArHjwBX0V4cCAJf1tHWi12JwJhWRMRL2l8A3tYXUV3cXJUeFQTRXp1cR4mHRdVMw', '', 9999),
  _pl('ofm_naj_bity', 'OpenFM Najlepsze Polskie Bity', 'pop,dance,polskie', 128, ['https://getradio.reconv.pl/openfm?s=najlepsze-polskie-bity'], 'https://v.wpimg.pl/ZjhiLmpwdQsJCzpeXwx4HkpTbgQZVXZIHUt2T19BaloQRiMdFRk8B0UcPAEfFj5HCRklQwcHOQ4GRzwBXxFoU1ENelpCWjxZCw1hWRZEP0dRD3UIXUI7XgoMdVlCTjxSCkcmHRdVJw', '', 9999),
  _pl('ofm_hiphop_usa', 'OpenFM Hip-Hop USA', 'hip-hop,rap', 128, ['https://getradio.reconv.pl/openfm?s=hip-hop-usa'], 'https://v.wpimg.pl/ZjNjLmpwdQsvCDpeXwx4HmxQbgQZVXZIO0h2T19Balo2RSMdFRk8B2MfPAEfFj5HLxolQwcHOQ4gRDwBX05vXHwPe1tBWj8LKFphWUgWY0d2XikPXRE8XXoPKQlFRjxZLUQmHRdVJw', '', 9999),
  _pl('ofm_edm', 'OpenFM EDM Anthems', 'dance,electronic', 128, ['https://getradio.reconv.pl/openfm?s=edm-anthems'], 'https://v.wpimg.pl/OTlmLmpwYDUNDzpeXwxtIE5XbgQZVWN2GU92T19Bf2QUQiMdFRkpOUEYPAEfFit5DR0lQwcHLDACQzwBX0csZQ9delVEWixjXl1hWRNOenlVWnRVXUEsYV9UeFkVFHZtCkMmHRdVMg', '', 9999),
  _pl('ofm_80s_90s', 'OpenFM 80s 90s Hits', 'retro,80s,90s', 128, ['https://getradio.reconv.pl/openfm?s=80s-90s-hits'], 'https://v.wpimg.pl/ZTc3LmpwdTUCUTpeXwx4IEEJbgQZVXZ2FhF2T19BamQbHCMdFRk8OU5GPAEfFj55AkMlQwcHOTANHTwBXxNoNwJQeFhEWmlsBQVhWRVPO3laUXwLXUA5YgICfQ9AQj9jVB0mHRdVJw', '', 9999),
  _pl('ofm_80s', 'OpenFM 80s Hits', 'retro,80s', 128, ['https://getradio.reconv.pl/openfm?s=80s-hits'], 'https://v.wpimg.pl/MjM1LmpwYgssUzpeXwxvHm8LbgQZVWFIOBN2T19BfVo1HiMdFRkrB2BEPAEfFilHLEElQwcHLg4jHzwBX0F_XilSfFVHWn0MfFdhWRRFeUcvBioIXRIoWykIfV5CEX9ZeB8mHRdVMA', '', 9999),
  _pl('ofm_70_80_90', 'OpenFM Hity lat 70 80 90', 'retro,oldies', 128, ['https://getradio.reconv.pl/openfm?s=hity-lat-70-80-90'], 'https://v.wpimg.pl/YjMzLnBudgssGDpdbQ57Hm9AbgcrV3VIOFh2TG1DaVo1VSMeJxs_B2APPAItFD1HLAolQDUFOg4jVDwCbRQ9WyxMfVx6WGxdfB5hWnpGbEcsQ3Rfb004CHlJel91RDtZflQ8ACVXJA', '', 9999),
  _pl('ofm_popl_80', 'OpenFM Po Polsku 80', 'retro,polskie,80s', 128, ['https://getradio.reconv.pl/openfm?s=po-polsku-80'], 'https://v.wpimg.pl/YjI0LmpwdgsoUjpeXwx7HmsKbgQZVXVIPBJ2T19BaVoxHyMdFRk_B2RFPAEfFj1HKEAlQwcHOg4nHjwBXxJtCXlVfVRCWm5dLVVhWUkWaEcrAi1VXUVqU3wCKF8SRTtYfR4mHRdVJA', '', 9999),
  _pl('ofm_po_polsku', 'OpenFM Po Polsku', 'pop,rock,polskie', 128, ['https://getradio.reconv.pl/openfm?s=po-polsku'], 'https://v.wpimg.pl/ZGNlLmpwdSYvDjpeXwx4M2xWbgQZVXZlO052T19Banc2QyMdFRk8KmMZPAEfFj5qLxwlQwcHOSMgQjwBX0U7d35afFhCWmohd1phWRESbmp2Dn5ZXUA_cy9VeQgUQD4kK0ImHRdVJw', '', 9999),
  _pl('ofm_pl_caly_dz', 'OpenFM Polskie na Cały Dzień', 'pop,polskie', 128, ['https://getradio.reconv.pl/openfm?s=polskie-na-caly-dzien'], 'https://v.wpimg.pl/ZTFlLmpwdTUnDjpeXwx4IGRWbgQZVXZ2M052T19BamQ-QyMdFRk8OWsZPAEfFj55JxwlQwcHOTAoQjwBXxY5Mn9eKllFWjtmdl5hWRJDPnl_CnpUXU87YyBbeFQVQD9lI0ImHRdVJw', '', 9999),
  _pl('ofm_polo_dance', 'OpenFM Polo & Dance', 'dance,electronic', 128, ['https://getradio.reconv.pl/openfm?s=polo-dance'], 'https://v.wpimg.pl/MWNmLmpwYjYvDzpeXwxvI2xXbgQZVWF1O092T19BfWc2QiMdFRkrOmMYPAEfFil6Lx0lQwcHLjMgQzwBX0V-YXtaflkTWihgfFphWRNPenosX3laXRR6MypaKgtBRXw0KEMmHRdVMA', '', 9999),
  _pl('ofm_pop_caly', 'OpenFM Pop Na Cały Dzień', 'pop', 128, ['https://getradio.reconv.pl/openfm?s=pop-na-caly-dzien'], 'https://v.wpimg.pl/M2VjLmpwYlM3CDpeXwxvRnRQbgQZVWEQI0h2T19BfQIuRSMdFRkrX3sfPAEfFikfNxolQwcHLlY4RDwBX05-VmVYL1lDWn4EYgxhWUYUKx83CH5dXU50V29efl1EFX5XNUQmHRdVMA', '', 9999),
  _pl('ofm_rock_caly', 'OpenFM Rock Na Cały Dzień', 'rock', 128, ['https://getradio.reconv.pl/openfm?s=rock-na-caly-dzien'], 'https://v.wpimg.pl/OGQ2LmpwYCYwUDpeXwxtM3MIbgQZVWNlJBB2T19Bf3cpHSMdFRkpKnxHPAEfFitqMEIlQwcHLCM_HDwBX0F9cGkHKlVAWnsjYQthWUlCdmppU3QPXUQsdDAEeF5BQncjZxwmHRdVMg', '', 9999),
  _pl('ofm_ladies', 'OpenFM Ladies Party', 'pop,dance', 128, ['https://getradio.reconv.pl/openfm?s=ladies-party'], 'https://v.wpimg.pl/OWY2LmpwYDY4UDpeXwxtI3sIbgQZVWN1LBB2T19Bf2chHSMdFRkpOnRHPAEfFit6OEIlQwcHLDM3HDwBXxUrNWsEelVDWnxgbwVhWURDeHpgA3oMXUd8NWFReFtDFnYxbxwmHRdVMg', '', 9999),
  _pl('ofm_chill_caly', 'OpenFM Chill Na Cały Dzień', 'chillout', 128, ['https://getradio.reconv.pl/openfm?s=chill-na-caly-dzien'], 'https://v.wpimg.pl/YjRkLmpwdgszCTpeXwx7HnBRbgQZVXVIJ0l2T19BaVoqRCMdFRk_B38ePAEfFj1HMxslQwcHOg48RTwBXxJgDmUPeFwRWjxaaw9hWUAWPUdrXX9VXRVvD2cIL15EEzteNkUmHRdVJA', '', 9999),
  _pl('ofm_classic_pty', 'OpenFM Classic Party', 'retro,dance', 128, ['https://getradio.reconv.pl/openfm?s=classic-party'], 'https://v.wpimg.pl/ZmIwLmpwdQwoFTpeXwx4GWtNbgQZVXZPPFV2T19Bal0xWCMdFRk8AGQCPAEfFj5AKAclQwcHOQknWTwBX0A8DCtELQ4RWjwIf0dhWUBAP0AoEy8PXRQ8DywVfV5DQjwPeVkmHRdVJw', '', 9999),
  _pl('ofm_spokojne', 'OpenFM Spokojne Hity', 'chillout,ballads', 128, ['https://getradio.reconv.pl/openfm?s=spokojne-hity'], 'https://v.wpimg.pl/YjY5Lmpwdgs4VzpeXwx7HnsPbgQZVXVILBd2T19BaVohGiMdFRk_B3RAPAEfFj1HOEUlQwcHOg43GzwBX0A4XG0MfVlFWjsLPFNhWRNEYUdgVC5eXUQ6W2AMellFQDtcYBsmHRdVJA', '', 9999),
  _pl('ofm_90s_chill', 'OpenFM 90s Chill', 'retro,chillout', 128, ['https://getradio.reconv.pl/openfm?s=90s-chill'], 'https://v.wpimg.pl/NThkLmpwYTUJCTpeXwxsIEpRbgQZVWJ2HUl2T19BfmQQRCMdFRkoOUUePAEfFip5CRslQwcHLTAGRTwBXxJ8bV1aKFVCWnZsX1hhWUEVfnkJXXxbXUAsNl9SKVsTQHtsDEUmHRdVMw', '', 9999),
  _pl('ofm_po_polsku_60_70', 'Po Polsku 60s &amp; 70s', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=po-polsku-60-70'], 'https://v.wpimg.pl/NDkyLmpwYSUKGzpeXwxsMElDbgQZVWJmHlt2T19BfnQTViMdFRkoKUYMPAEfFippCgklQwcHLSAFVzwBXxUqIA8bfVgSWih2CUBhWUhHfGkKQS1dXUB-dQ8cel8VEXp9WVcmHRdVMw', '', 9999),
  _pl('ofm_1001_hits', '1001 Hits', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=1001-hits'], 'https://v.wpimg.pl/MzgzLmpwYhsGGDpeXwxvDkVAbgQZVWFYElh2T19BfUofVSMdFRkrF0oPPAEfFilXBgolQwcHLh4JVDwBX0J4HgEfflkWWilNV0lhWRYSdVdfHnpcXUR_HFJPKV4UQH5CVFQmHRdVMA', '', 9999),
  _pl('ofm_biesiada_slaska', 'Biesiada Śląska', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=biesiada-slaska'], 'https://v.wpimg.pl/NzI2LmpwYRsoUDpeXwxsDmsIbgQZVWJYPBB2T19BfkoxHSMdFRkoF2RHPAEfFipXKEIlQwcHLR4nHDwBX0coHn0ALVhHWnZLK1ZhWRMSKldxBHRYXUIsTHsAdAgTQHlIfxwmHRdVMw', '', 9999),
  _pl('ofm_weekend_chill', 'Weekend Chill', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=weekend-chill'], 'https://v.wpimg.pl/NGQzLmpwYSYwGDpeXwxsM3NAbgQZVWJlJFh2T19BfncpVSMdFRkoKnwPPAEfFipqMAolQwcHLSM_VDwBX0MsIjdCdQkTWn12YR9hWREVKmowGS5VXRQtcjUce19ARHojYlQmHRdVMw', '', 9999),
  _pl('ofm_vixa', 'Vixa', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=vixa'], 'https://v.wpimg.pl/Zjk3LmpwdQsKUTpeXwx4HkkJbgQZVXZIHhF2T19BaloTHCMdFRk8B0ZGPAEfFj5HCkMlQwcHOQ4FHTwBXxFvW14AfVQUWjtfXVFhWUdOP0dSBClZXRU8C1sGfwhETzxTXB0mHRdVJw', '', 9999),
  _pl('ofm_freszzz', 'Nowości', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=freszzz'], 'https://v.wpimg.pl/M2ExLmpwYlMkGjpeXwxvRmdCbgQZVWEQMFp2T19BfQI9VyMdFRkrX2gNPAEfFikfJAglQwcHLlYrVjwBXxYuAXNKL1lBWi8KIUBhWUJGfB98SCoOXRR0BHRNfQ4UTn5TdFYmHRdVMA', '', 9999),
  _pl('ofm_impreza_pl', 'Impreza PL', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=impreza-pl'], 'https://v.wpimg.pl/ZDNlLmpwdSUvDjpeXwx4MGxWbgQZVXZmO052T19BanQ2QyMdFRk8KWMZPAEfFj5pLxwlQwcHOSAgQjwBX0U7dXtZdF1FWmMheF1hWUEUbmksCntYXUNufXdcKVpHTj53K0ImHRdVJw', '', 9999),
  _pl('ofm_weekend_hits', 'Weekend Hits', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=weekend-hits'], 'https://v.wpimg.pl/NDFmLmpwYSUnDzpeXwxsMGRXbgQZVWJmM092T19BfnQ-QiMdFRkoKWsYPAEfFippJx0lQwcHLSAoQzwBX0QocyAIeQsSWih2JAthWRZOe2knCH4IXUAoJ3FZe1lJRXp1IEMmHRdVMw', '', 9999),
  _pl('ofm_90s_hits', '90s Hits', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=90s-hits'], 'https://v.wpimg.pl/MWE4LmpwYjYkVjpeXwxvI2cObgQZVWF1MBZ2T19BfWc9GyMdFRkrOmhBPAEfFil6JEQlQwcHLjMrGjwBX04uYnUFfA8UWnxgJAVhWUJOeHp8AS9YXUJ8YXYFLlhHFHw2fRomHRdVMA', '', 9999),
  _pl('ofm_to_jest_hip_hop', 'To Jest Hip-Hop', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=to-jest-hip-hop'], 'https://v.wpimg.pl/N2VlLmpwYVM3DjpeXwxsRnRWbgQZVWIQI052T19BfgIuQyMdFRkoX3sZPAEfFiofNxwlQwcHLVY4QjwBXxQqCjMKdVwSWi0EYQhhWRNAeR9vCClbXRYvVzQOeFVJQHlXM0ImHRdVMw', '', 9999),
  _pl('ofm_500_hip_hop_hit', '500 Hip-Hop Hits', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=500-hip-hop-hits'], 'https://v.wpimg.pl/YTBiLmpwdjUjCzpeXwx7IGBTbgQZVXV2N0t2T19BaWQ6RiMdFRk_OW8cPAEfFj15IxklQwcHOjAsRzwBX0M4YyZaf18UWm4wJFhhWUdGaXkjC3gOXUBvNnZQdVpARzhkIEcmHRdVJA', '', 9999),
  _pl('ofm_top_hits', 'Top 2026 Hits', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=top-hits'], 'https://v.wpimg.pl/ZDk2LmpwdSUKUDpeXwx4MEkIbgQZVXZmHhB2T19BanQTHSMdFRk8KUZHPAEfFj5pCkIlQwcHOSAFHDwBX0A5fV5WfVREWm9yWwthWUVAPGkKUCpYXU88J1sGLV0SRz59XRwmHRdVJw', '', 9999),
  _pl('ofm_popularne', 'Tego Się Słucha', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=popularne'], 'https://v.wpimg.pl/ZGE2LmpwdSYkUDpeXwx4M2cIbgQZVXZlMBB2T19Banc9HSMdFRk8KmhHPAEfFj5qJEIlQwcHOSMrHDwBX084JHMALgkTWj5xdQFhWUUWPGp8V35fXRM8cXZTdV8VRz4mcxwmHRdVJw', '', 9999),
  _pl('ofm_disco_polo_clas', 'Disco Polo Classic', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=disco-polo-classic'], 'https://v.wpimg.pl/YmU5Lmpwdgw0VzpeXwx7GXcPbgQZVXVPIBd2T19BaV0tGiMdFRk_AHhAPAEfFj1ANEUlQwcHOgk7GzwBX05uWzRQfAxEWmFUNgdhWUYRbkBtAXtcXUY9WWJTeFwUFDsIbBsmHRdVJA', '', 9999),
  _pl('ofm_00s_hits', 'Hity lat 2000.', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=00s-hits'], 'https://v.wpimg.pl/YzUzLmpwdhs0GDpeXwx7DndAbgQZVXVYIFh2T19BaUotVSMdFRk_F3gPPAEfFj1XNAolQwcHOh47VDwBXxE6HmcYLVgTWjxCbU5hWUYRbVdsTypYXRVoTzRLfw8UEjpPZlQmHRdVJA', '', 9999),
  _pl('ofm_na_gwiazdke', 'Na Gwiazdkę', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=na-gwiazdke'], 'https://v.wpimg.pl/NmFmLnBuYQwnDzpdbQ5sGWRXbgcrV2JPM092TG1Dfl0-QiMeJxsoAGsYPAItFCpAJx0lQDUFLQkoQzwCbRN-VH9af1sgWHwLIw9hWicQL0AnWHhZbxN6DCNYe1x0RXgMIEM8ACVXMw', '', 9999),
  _pl('ofm_10s_hits', '10s Hits', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=10s-hits'], 'https://v.wpimg.pl/MjgwLmpwYgsGFTpeXwxvHkVNbgQZVWFIElV2T19BfVofWCMdFRkrB0oCPAEfFilHBgclQwcHLg4JWTwBXxEpWQYTKVUWWnlTBhVhWUdFLEdfTngIXRMsDlBFfFoRQH9SV1kmHRdVMA', '', 9999),
  _pl('ofm_drumnbass', 'Drum\'n\'Bass', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=drumnbass'], 'https://v.wpimg.pl/MzViLmpwYhs3CzpeXwxvDnRTbgQZVWFYI0t2T19BfUouRiMdFRkrF3scPAEfFilXNxklQwcHLh44RzwBX0R_GGJdKV9CWi4YZF5hWUZFL1c0DH5VXRZ0H28KLlQUR35PNEcmHRdVMA', '', 9999),
  _pl('ofm_summerpolo', 'Latino PL', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=summerpolo'], 'https://v.wpimg.pl/NGQwLmpwYSYwFTpeXwxsM3NNbgQZVWJlJFV2T19BfncpWCMdFRkoKnwCPAEfFipqMAclQwcHLSM_WTwBX0MtIzMVdVsWWnYjaUVhWRRPLWozRXpcXUN8I2dGeloSRnojYVkmHRdVMw', '', 9999),
  _pl('ofm_klub_90', '90s Dance', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=klub-90'], 'https://v.wpimg.pl/ZjU3LmpwdQs0UTpeXwx4HncJbgQZVXZIIBF2T19BalotHCMdFRk8B3hGPAEfFj5HNEMlQwcHOQ47HTwBX0RiU2YFf1lJWm4OYQFhWREWb0c3VX0LXRM_X2VQelwUQDxfYh0mHRdVJw', '', 9999),
  _pl('ofm_80s_rock', '80s Rock', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=80s-rock'], 'https://v.wpimg.pl/YWNlLmpwdjYvDjpeXwx7I2xWbgQZVXV1O052T19BaWc2QyMdFRk_OmMZPAEfFj16LxwlQwcHOjMgQjwBX0RrZStefVQRWmpvLVphWRMVa3ovW3RZXRU_Yi8OKAgUQDg0K0ImHRdVJA', '', 9999),
  _pl('ofm_trening', 'Trening', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=trening'], 'https://v.wpimg.pl/NTQ4LmpwYTUwVjpeXwxsIHMObgQZVWJ2JBZ2T19BfmQpGyMdFRkoOXxBPAEfFip5MEQlQwcHLTA_GjwBXxR8YzUHL1QWWi9kYQ1hWRIWfXloDShcXRMsMmcMfV0UTntgaRomHRdVMw', '', 9999),
  _pl('ofm_house', 'Ibiza Party', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=house'], 'https://v.wpimg.pl/MTRhLmpwYjUzCjpeXwxvIHBSbgQZVWF2J0p2T19BfWQqRyMdFRkrOX8dPAEfFil5MxglQwcHLjA8RjwBX097MjZbKFRIWnRnMVhhWUdDeXlqXylVXUQoZmZbfQxGQnxgM0YmHRdVMA', '', 9999),
  _pl('ofm_do_auta_club', 'Do Auta Club', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=do-auta-club'], 'https://v.wpimg.pl/MDhkLmpwYiUJCTpeXwxvMEpRbgQZVWFmHUl2T19BfXQQRCMdFRkrKUUePAEfFilpCRslQwcHLiAGRTwBXxQucFxcdAlAWnx0X1hhWRIWe2lRWX4PXUZ8c1AOfwwRRX18DEUmHRdVMA', '', 9999),
  _pl('ofm_hip_hop_pl', 'Hip-Hop PL', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=hip-hop-pl'], 'https://v.wpimg.pl/MTU5LmpwYjU0VzpeXwxvIHcPbgQZVWF2IBd2T19BfWQtGiMdFRkrOXhAPAEfFil5NEUlQwcHLjA7GzwBX0UrNzMHfVpDWnpgZwdhWUMUeXk0BnlUXRN4MG1RKV8TQHxhbBsmHRdVMA', '', 9999),
  _pl('ofm_latino_hits', 'Latino Hits', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=latino-hits'], 'https://v.wpimg.pl/ZGIzLmpwdSYoGDpeXwx4M2tAbgQZVXZlPFh2T19BancxVSMdFRk8KmQPPAEfFj5qKAolQwcHOSMnVDwBXxNsJXoff1URWmsmfBxhWRMWbGooHCkMXRJsJSpCeFhDRz4lelQmHRdVJw', '', 9999),
  _pl('ofm_biesiada', 'Biesiada', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=biesiada'], 'https://v.wpimg.pl/ZjU5LmpwdQs0VzpeXwx4HncPbgQZVXZIIBd2T19BalotGiMdFRk8B3hAPAEfFj5HNEUlQwcHOQ47GzwBXxE7XW1UeAlHWmJSbQNhWUUTY0dsBn9ZXUFsWDMBKVgUEjxfbBsmHRdVJw', '', 9999),
  _pl('ofm_beats_bass', 'Beats &amp; Bass', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=beats-bass'], 'https://v.wpimg.pl/YzY1Lmpwdhs4UzpeXwx7DnsLbgQZVXVYLBN2T19BaUohHiMdFRk_F3REPAEfFj1XOEElQwcHOh43HzwBX0RtGGpUfl9CWj1ObwlhWRJEb1dhU3kIXURhQzoHLlgVFDpMbB8mHRdVJA', '', 9999),
  _pl('ofm_w_podrozy', 'W Podróży', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=w-podrozy'], 'https://v.wpimg.pl/ZDkzLmpwdSUKGDpeXwx4MElAbgQZVXZmHlh2T19BanQTVSMdFRk8KUYPPAEfFj5pCgolQwcHOSAFVDwBX0RvcghKLVUTWm8lXB9hWUEVPmkJTXQIXUI4fFNMeF1AFT59WFQmHRdVJw', '', 9999),
  _pl('ofm_alt_freszzz', 'Świeże Dźwięki', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=alt-freszzz'], 'https://v.wpimg.pl/ZmQ4LmpwdQwwVjpeXwx4GXMObgQZVXZPJBZ2T19Bal0pGyMdFRk8AHxBPAEfFj5AMEQlQwcHOQk_GjwBX0duXmkEfw5IWmxYYVFhWUkVbEAzUShdXUVpXWcNeVRERjwJaRomHRdVJw', '', 9999),
  _pl('ofm_24h_party_best_', 'Viral FM', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=24h-party-best-djs'], 'https://v.wpimg.pl/YzEzLmpwdhskGDpeXwx7DmdAbgQZVXVYMFh2T19BaUo9VSMdFRk_F2gPPAEfFj1XJAolQwcHOh4rVDwBX08_HndPfFoRWmxDJ01hWUlDOFd8TikPXUFtSHMbdVhJQjpLdlQmHRdVJA', '', 9999),
  _pl('ofm_jazz', 'Jazz Cafe', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=jazz'], 'https://v.wpimg.pl/MmFiLmpwYgwnCzpeXwxvGWRTbgQZVWFPM0t2T19BfV0-RiMdFRkrAGscPAEfFilAJxklQwcHLgkoRzwBX0d1CyRRL1hCWixVdg9hWRVDeUB_XilcXRZ0W3YNKQsVRn8MJEcmHRdVMA', '', 9999),
  _pl('ofm_500_party_hits', '500 Party Hits', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=500-party-hits'], 'https://v.wpimg.pl/NjNhLmpwYQsvCjpeXwxsHmxSbgQZVWJIO0p2T19Bflo2RyMdFRkoB2MdPAEfFipHLxglQwcHLQ4gRjwBX094XXwKdQgRWn4Odl1hWUQRKEcsWSpaXUZ_CCwJf1xHFXhZL0YmHRdVMw', '', 9999),
  _pl('ofm_koncentracja', 'Koncentracja', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=koncentracja'], 'https://v.wpimg.pl/OGNjLmpwYCYvCDpeXwxtM2xQbgQZVWNlO0h2T19Bf3c2RSMdFRkpKmMfPAEfFitqLxolQwcHLCMgRDwBXxQtcCtTLQxEWnxwfg5hWUdDf2ovCC1eXREqI3kMeVkREnckLUQmHRdVMg', '', 9999),
  _pl('ofm_radio_eska', 'Radio ESKA', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=radio-eska'], 'https://v.wpimg.pl/NTMyLmpwYTUsGzpeXwxsIG9DbgQZVWJ2OFt2T19BfmQ1ViMdFRkoOWAMPAEfFip5LAklQwcHLTAjVzwBXxZ5ZCwfeQkSWncxLkthWRVFLXkvSXtcXUd8YywbLlhFR3tnf1cmHRdVMw', '', 9999),
  _pl('ofm_alt_club', 'Pełny Odlot', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=alt-club'], 'https://v.wpimg.pl/ZGE1LmpwdSYkUzpeXwx4M2cLbgQZVXZlMBN2T19Banc9HiMdFRk8KmhEPAEfFj5qJEElQwcHOSMrHzwBX087cCcIfFUVWjhxfAhhWUZGOWonUnxbXUZicCdTLlxEQT4mcB8mHRdVJw', '', 9999),
  _pl('ofm_praca_rock', 'Praca Rock', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=praca-rock'], 'https://v.wpimg.pl/YTdmLmpwdjUFDzpeXwx7IEZXbgQZVXV2EU92T19BaWQcQiMdFRk_OUkYPAEfFj15BR0lQwcHOjAKQzwBXxFtNVFVfF1JWm1mU1RhWRUROnlcWHxUXUVpbFJffVgSFThjAkMmHRdVJA', '', 9999),
  _pl('ofm_hip_hop_freszzz', 'Hip-Hop Freszzz', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=hip-hop-freszzz'], 'https://v.wpimg.pl/MTJhLmpwYjUrCjpeXwxvIGhSbgQZVWF2P0p2T19BfWQyRyMdFRkrOWcdPAEfFil5KxglQwcHLjAkRjwBX0V9bSkLKl1AWn1tel1hWUIWdHlyCXlfXU97N3MOfVsVT3xmK0YmHRdVMA', '', 9999),
  _pl('ofm_szanty', 'Szanty', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=szanty'], 'https://v.wpimg.pl/MTBmLmpwYjUjDzpeXwxvIGBXbgQZVWF2N092T19BfWQ6QiMdFRkrOW8YPAEfFil5Ix0lQwcHLjAsQzwBX0R6MiMLKg5BWnxjcFhhWUhGfHkjDi5eXRN7MHZVeFQSRHxkJEMmHRdVMA', '', 9999),
  _pl('ofm_radiowe_hity', 'Radiowe Hity', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=radiowe-hity'], 'https://v.wpimg.pl/ZGYyLmpwdSY4GzpeXwx4M3tDbgQZVXZlLFt2T19BanchViMdFRk8KnQMPAEfFj5qOAklQwcHOSM3VzwBXxJufjhLe1QRWjhxPEFhWUZEa2o4Sn4LXUBvdztLel1DTz4ha1cmHRdVJw', '', 9999),
  _pl('ofm_koledy', 'Kolędy', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=koledy'], 'https://v.wpimg.pl/N2E1LnBuYVMkUzpdbQ5sRmcLbgcrV2IQMBN2TG1DfgI9HiMeJxsoX2hEPAItFCofJEElQDUFLVYrHzwCbUF9CyYFdQsjWCgKfFJhWiFFeB98Ai4Kb00oBnwHfwsjFHlTcB88ACVXMw', '', 9999),
  _pl('ofm_ballady_wszech_', 'Ballady Wszech Czasów', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=ballady-wszech-czasow'], 'https://v.wpimg.pl/ZTQ5LmpwdTUwVzpeXwx4IHMPbgQZVXZ2JBd2T19BamQpGiMdFRk8OXxAPAEfFj55MEUlQwcHOTA_GzwBXxRtMDIDfAtDWm0yaQVhWUVDaHloDX1cXRNobDRQfAxGET9gaBsmHRdVJw', '', 9999),
  _pl('ofm_italo_disco', 'Italo Disco', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=italo-disco'], 'https://v.wpimg.pl/M2UwLmpwYlM0FTpeXwxvRndNbgQZVWEQIFV2T19BfQItWCMdFRkrX3gCPAEfFikfNAclQwcHLlY7WTwBX08vVzZGfQgSWn9WbBNhWUQRfR80QigPXRJ6B2cWKFkVT35XZVkmHRdVMA', '', 9999),
  _pl('ofm_top_wszech_czas', 'Top Wszech Czasów - Świat', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=top-wszech-czasow-swiat'], 'https://v.wpimg.pl/MjllLmpwYgsNDjpeXwxvHk5WbgQZVWFIGU52T19BfVoUQyMdFRkrB0EZPAEfFilHDRwlQwcHLg4CQjwBXxV8Ul0OfgtCWn5bXw5hWUBEfEcODn9YXU4pDltdeVhIEn9TCUImHRdVMA', '', 9999),
  _pl('ofm_kraina_lagodnos', 'Kraina Łagodności', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=kraina-lagodnosci'], 'https://v.wpimg.pl/NmMzLmpwYQwsGDpeXwxsGW9AbgQZVWJPOFh2T19Bfl01VSMdFRkoAGAPPAEfFipALAolQwcHLQkjVDwBX099Wy9NKQwTWihZdU5hWRIVe0AsQnQMXUF2Wi5MLl9DT3gOflQmHRdVMw', '', 9999),
  _pl('ofm_polskie_reggae', 'Polskie Reggae', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=polskie-reggae'], 'https://v.wpimg.pl/Zjk1LmpwdQsKUzpeXwx4HkkLbgQZVXZIHhN2T19BaloTHiMdFRk8B0ZEPAEfFj5HCkElQwcHOQ4FHzwBX0VqCQpQeQ5JWjtdUglhWUZBYkcKCShcXU5uCVIHeglAQDxTXh8mHRdVJw', '', 9999),
  _pl('ofm_500_rnb_hits', '500 R\'n\'B Hits', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=500-rnb-hits'], 'https://v.wpimg.pl/MGM3LmpwYiYsUTpeXwxvM28JbgQZVWFlOBF2T19BfXc1HCMdFRkrKmBGPAEfFilqLEMlQwcHLiMjHTwBXxF9dn5SeVQTWn4kfQRhWUEVf2ovBS9eXRR_I3wLfAlHTn0keh0mHRdVMA', '', 9999),
  _pl('ofm_smutne_piosenki', 'Smutno...', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=smutne-piosenki'], 'https://v.wpimg.pl/NWI5LmpwYTYoVzpeXwxsI2sPbgQZVWJ1PBd2T19BfmcxGiMdFRkoOmRAPAEfFip6KEUlQwcHLTMnGzwBXxJ7YypXfFwUWnxjeQxhWRFBKHpwAnkJXUB-bn0HdFhIFns1cBsmHRdVMw', '', 9999),
  _pl('ofm_smooth_jazz', 'Smooth Jazz', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=smooth-jazz'], 'https://v.wpimg.pl/ODI2LmpwYCUoUDpeXwxtMGsIbgQZVWNmPBB2T19Bf3QxHSMdFRkpKWRHPAEfFitpKEIlQwcHLCAnHDwBX0F5Ji1UdA5EWit8KwNhWUUWfmkoASlfXRYqICwLdF8SQnd2fxwmHRdVMg', '', 9999),
  _pl('ofm_po_polsku_80s_9', 'Po Polsku 80s &amp; 90s', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=po-polsku-80s-90s'], 'https://v.wpimg.pl/Y2JhLmpwdlMrCjpeXwx7RmhSbgQZVXUQP0p2T19BaQIyRyMdFRk_X2cdPAEfFj0fKxglQwcHOlYkRjwBXxVoV3paew5HWmkDf19hWUEVaR9yXHUMXRQ7US8KLQ5DFDpQK0YmHRdVJA', '', 9999),
  _pl('ofm_pozytywki', 'Pozytywki', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=pozytywki'], 'https://v.wpimg.pl/MWEwLmpwYjYkFTpeXwxvI2dNbgQZVWF1MFV2T19BfWc9WCMdFRkrOmgCPAEfFil6JAclQwcHLjMrWTwBX0cpZyBFfVREWnVhdURhWRVPf3p9Fn9VXRErMXMWeFRGRnw2dVkmHRdVMA', '', 9999),
  _pl('ofm_hygge', 'Kocyk', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=hygge'], 'https://v.wpimg.pl/MjgzLmpwYgsGGDpeXwxvHkVAbgQZVWFIElh2T19BfVofVSMdFRkrB0oPPAEfFilHBgolQwcHLg4JVDwBX0V4D1BJeVtJWnULVUlhWUJCdEcFG34JXUB1X1FCKA8VFX9SVFQmHRdVMA', '', 9999),
  _pl('ofm_piano_chill', 'Piano Chill', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=piano-chill'], 'https://v.wpimg.pl/Y2E2LmpwdlMkUDpeXwx7RmcIbgQZVXUQMBB2T19BaQI9HSMdFRk_X2hHPAEfFj0fJEIlQwcHOlYrHDwBX046BnFRLwsRWmsBJgVhWUcSah98AXlUXUJoVyNWLw9ERTpTcxwmHRdVJA', '', 9999),
  _pl('ofm_po_polsku_90', 'Po Polsku 90s', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=po-polsku-90'], 'https://v.wpimg.pl/OTE3LmpwYDUkUTpeXwxtIGcJbgQZVWN2MBF2T19Bf2Q9HCMdFRkpOWhGPAEfFit5JEMlQwcHLDArHTwBXxJ8YnVVL1VJWn5kJAZhWUZGfnknAC1bXUF_YiQBdV0SQ3Zlch0mHRdVMg', '', 9999),
  _pl('ofm_retro_cafe', 'Retro Cafe', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=retro-cafe'], 'https://v.wpimg.pl/OGJiLmpwYCYrCzpeXwxtM2hTbgQZVWNlP0t2T19Bf3cyRiMdFRkpKmccPAEfFitqKxklQwcHLCMkRzwBXxV6Ii4LKA5AWi4iL15hWRRHeWpyUXpdXU8tdy9fKAxARnclKEcmHRdVMg', '', 9999),
  _pl('ofm_500_reggae_hits', '500 Reggae Hits', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=500-reggae-hits'], 'https://v.wpimg.pl/MDlhLmpwYiUNCjpeXwxvME5SbgQZVWFmGUp2T19BfXQURyMdFRkrKUEdPAEfFilpDRglQwcHLiACRjwBX0csJQ9cdFsVWn10DQ5hWUJDKGkOCihcXRN7dF1ddQtFR319DUYmHRdVMA', '', 9999),
  _pl('ofm_500_electronic_', '500 Electronic Hits', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=500-electronic-hits'], 'https://v.wpimg.pl/N2E1LmpwYVMkUzpeXwxsRmcLbgQZVWIQMBN2T19BfgI9HiMdFRkoX2hEPAEfFiofJEElQwcHLVYrHzwBX095BXwFeQtEWn8EfQNhWUVCdx99CHlYXRF8AXcGLgxCFHlTcB8mHRdVMw', '', 9999),
  _pl('ofm_kolysanki', 'Kołysanki', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=kolysanki'], 'https://v.wpimg.pl/ZGNjLmpwdSYvCDpeXwx4M2xQbgQZVXZlO0h2T19Banc2RSMdFRk8KmMfPAEfFj5qLxolQwcHOSMgRDwBXxFqJXhYLVkVWjx3fQlhWUhHYmovC39aXU84dH1afg9AQj4kLUQmHRdVJw', '', 9999),
  _pl('ofm_work_vibes', 'Work Vibes', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=work-vibes'], 'https://v.wpimg.pl/NDZjLnBuYSU7CDpdbQ5sMHhQbgcrV2JmL0h2TG1DfnQiRSMeJxsoKXcfPAItFCppOxolQDUFLSA0RDwCbRF9cjtafFt3WH4lYghhWidMKGk7Wn0Kb0EvITtfdFsmRnpyOUQ8ACVXMw', '', 9999),
  _pl('ofm_muzyka_klasyczn', 'Relaks Przy Klasyce', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=muzyka-klasyczna'], 'https://v.wpimg.pl/NDk5LmpwYSUKVzpeXwxsMEkPbgQZVWJmHhd2T19BfnQTGiMdFRkoKUZAPAEfFippCkUlQwcHLSAFGzwBX0QtJ11RfA5GWisiWgRhWUIUd2kKUX5YXRR-Jw0EeFxIQHp9UhsmHRdVMw', '', 9999),
  _pl('ofm_relaks', 'Relaks', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=relaks'], 'https://v.wpimg.pl/Y2IzLmpwdlMoGDpeXwx7RmtAbgQZVXUQPFh2T19BaQIxVSMdFRk_X2QPPAEfFj0fKAolQwcHOlYnVDwBX09oUHgYfVtCWmgEfEJhWUNFYR8rGy5UXRZtVCofdAtITzpQelQmHRdVJA', '', 9999),
  _pl('ofm_classic_hits', 'Classic Hits', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=classic-hits'], 'https://v.wpimg.pl/MDFlLmpwYiUnDjpeXwxvMGRWbgQZVWFmM052T19BfXQ-QyMdFRkrKWsZPAEfFilpJxwlQwcHLiAoQjwBXxMsdHZbL15JWighc1thWUkSfml_Wy5ZXU96IHUNfFoTTn11I0ImHRdVMA', '', 9999),
  _pl('ofm_muzyka_filmowa', 'Muzyka Filmowa', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=muzyka-filmowa'], 'https://v.wpimg.pl/NTdlLmpwYTUFDjpeXwxsIEZWbgQZVWJ2EU52T19BfmQcQyMdFRkoOUkZPAEfFip5BRwlQwcHLTAKQjwBX0R6YAINLg9IWn9tVV9hWUUULHldD3lUXUZ2bVdVfQgWFntjAUImHRdVMw', '', 9999),
  _pl('ofm_top_wszech_czas_1', 'Top Wszech Czasow - Rock PL', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=top-wszech-czasow-rock-pl'], 'https://v.wpimg.pl/MjdiLmpwYgsFCzpeXwxvHkZTbgQZVWFIEUt2T19BfVocRiMdFRkrB0kcPAEfFilHBRklQwcHLg4KRzwBXxJ7XlVbe1tEWn9aBllhWUQTe0dcXi5fXRV_WgZaewkURn9dBkcmHRdVMA', '', 9999),
  _pl('ofm_love', 'Love', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=love'], 'https://v.wpimg.pl/NTY1LmpwYTU4UzpeXwxsIHsLbgQZVWJ2LBN2T19BfmQhHiMdFRkoOXREPAEfFip5OEElQwcHLTA3HzwBX0AqNT0DdVVDWntsP1JhWUBOfXk7BC8JXRMoY2AGLl8TRHtibB8mHRdVMw', '', 9999),
  _pl('ofm_top_wszech_czas_2', 'Top Wszech Czasów - Rock', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=top-wszech-czasow-rock'], 'https://v.wpimg.pl/M2E1LmpwYlMkUzpeXwxvRmcLbgQZVWEQMBN2T19BfQI9HiMdFRkrX2hEPAEfFikfJEElQwcHLlYrHzwBX0MvV3cFeAgRWisFJ1BhWRFAeR99A3paXRV0A3AFKlQUQn5TcB8mHRdVMA', '', 9999),
  _pl('ofm_dobry_wieczor', 'Dobry Wieczór', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=dobry-wieczor'], 'https://v.wpimg.pl/Njg3LmpwYQsGUTpeXwxsHkUJbgQZVWJIEhF2T19BflofHCMdFRkoB0pGPAEfFipHBkMlQwcHLQ4JHTwBX0N_DF4KKVpIWnkJVARhWUBHfUdfVnxaXU8rDwYLel5AFHhSUB0mHRdVMw', '', 9999),
  _pl('ofm_polskie_ballady', 'Polskie Ballady', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=polskie-ballady'], 'https://v.wpimg.pl/YjY5Lmpwdgs4VzpeXwx7HnsPbgQZVXVILBd2T19BaVohGiMdFRk_B3RAPAEfFj1HOEUlQwcHOg43GzwBXxVgXztRKAxAWm4PbwNhWUVFOkc7BnQIXRRgX2sNeVVIFjtcYBsmHRdVJA', '', 9999),
  _pl('ofm_happy', 'Happy', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=happy'], 'https://v.wpimg.pl/NmRiLmpwYQwzCzpeXwxsGXBTbgQZVWJPJ0t2T19Bfl0qRiMdFRkoAH8cPAEfFipAMxklQwcHLQk8RzwBX0EvW2pRdFlBWnwMYgxhWUAWL0BqC39UXRJ_XmVbLggUT3gJMEcmHRdVMw', '', 9999),
  _pl('ofm_punk_rock', 'Punk Rock', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=punk-rock'], 'https://v.wpimg.pl/MDdlLmpwYiUFDjpeXwxvMEZWbgQZVWFmEU52T19BfXQcQyMdFRkrKUkZPAEfFilpBRwlQwcHLiAKQjwBX0coJQEIKFxJWnxwUg1hWUJAeGkGXSldXUF7clQKKQwWFX1zAUImHRdVMA', '', 9999),
  _pl('ofm_do_auta_rock', 'Do Auta Rock', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=do-auta-rock'], 'https://v.wpimg.pl/NTY5LmpwYTU4VzpeXwxsIHsPbgQZVWJ2LBd2T19BfmQhGiMdFRkoOXRAPAEfFip5OEUlQwcHLTA3GzwBX0QtZGlTdFlIWn42b1BhWUYVd3lgVHlUXUR8YmkELlsWT3tiYBsmHRdVMw', '', 9999),
  _pl('ofm_500_alternative', '500 Alternative Hits', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=500-alternative-hits'], 'https://v.wpimg.pl/ODdlLmpwYCUFDjpeXwxtMEZWbgQZVWNmEU52T19Bf3QcQyMdFRkpKUkZPAEfFitpBRwlQwcHLCAKQjwBXxMqIVVVfQlGWnt9VlphWRQTe2ldWy0OXUF_dVQPKQhCTndzAUImHRdVMg', '', 9999),
  _pl('ofm_90s_rock', '90s Rock', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=90s-rock'], 'https://v.wpimg.pl/ZWJlLmpwdTYrDjpeXwx4I2hWbgQZVXZ1P052T19BamcyQyMdFRk8OmcZPAEfFj56KxwlQwcHOTMkQjwBX0RpNCtUeVxFWjg1eQlhWUJEY3ooCH1UXURsZHkKdQtFET81L0ImHRdVJw', '', 9999),
  _pl('ofm_polska_rocks', 'Polska Rocks!', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=polska-rocks'], 'https://v.wpimg.pl/YjVkLmpwdgs3CTpeXwx7HnRRbgQZVXVII0l2T19BaVouRCMdFRk_B3sePAEfFj1HNxslQwcHOg44RTwBXxFuUjNceVRAWjwPZFphWRNPbEdvUi1fXU5hUm9feAxEEjtfMkUmHRdVJA', '', 9999),
  _pl('ofm_we_dwoje', 'We Dwoje', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=we-dwoje'], 'https://v.wpimg.pl/MzE3LmpwYhskUTpeXwxvDmcJbgQZVWFYMBF2T19BfUo9HCMdFRkrF2hGPAEfFilXJEMlQwcHLh4rHTwBX0F1QnQDelUWWi4cfABhWUBCeld9Ci4LXUF9SHwFel9BQn5Lch0mHRdVMA', '', 9999),
  _pl('ofm_sexy_soul_rnb', 'Soul &amp; R\'n\'B Cafe', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=sexy-soul-rnb'], 'https://v.wpimg.pl/Nzg2LmpwYRsGUDpeXwxsDkUIbgQZVWJYEhB2T19BfkofHSMdFRkoF0pHPAEfFipXBkIlQwcHLR4JHDwBX0V4TQIHe11EWipMVQFhWUBDKlcGVnRbXRV8HgRQewsTTnlCURwmHRdVMw', '', 9999),
  _pl('ofm_chill_lofi_beat', 'Chill &amp; Lofi Beats', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=chill-lofi-beats'], 'https://v.wpimg.pl/ZmY3LmpwdQw4UTpeXwx4GXsJbgQZVXZPLBF2T19Bal0hHCMdFRk8AHRGPAEfFj5AOEMlQwcHOQk3HTwBXxI5CWlWew4RWmleblFhWRNOOEA4BH5bXU5sW2wKLgkRRTwLbh0mHRdVJw', '', 9999),
  _pl('ofm_bajki', 'Bajki', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=bajki'], 'https://v.wpimg.pl/MTdiLmpwYjUFCzpeXwxvIEZTbgQZVWF2EUt2T19BfWQcRiMdFRkrOUkcPAEfFil5BRklQwcHLjAKRzwBX0J7bF1ceV1AWi4yUQ1hWUlOdXkFCHlUXRR_NVwPeV5DE3xjBkcmHRdVMA', '', 9999),
  _pl('ofm_80s_chill', '80s Chill', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=80s-chill'], 'https://v.wpimg.pl/OThlLnBuYDUJDjpdbQ5tIEpWbgcrV2N2HU52TG1Df2QQQyMeJxspOUUZPAItFCt5CRwlQDUFLDAGQjwCbRR5ZFldKgghWCpkWwphWntEK3lQXC5Yb0J3Yw5eKQokRHZsDUI8ACVXMg', '', 9999),
  _pl('ofm_alt_cafe', 'Alt Cafe', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=alt-cafe'], 'https://v.wpimg.pl/NTk2LmpwYTUKUDpeXwxsIEkIbgQZVWJ2HhB2T19BfmQTHSMdFRkoOUZHPAEfFip5CkIlQwcHLTAFHDwBXxF3NVoBelVJWnxnWgFhWRRGK3kJUH1cXUZ8ZQgEeVxCT3ttXRwmHRdVMw', '', 9999),
  _pl('ofm_disco_polo_fres', 'Disco Polo Nowości 2026', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=disco-polo-freszzz'], 'https://v.wpimg.pl/YWM0LmpwdjYsUjpeXwx7I28KbgQZVXV1OBJ2T19BaWc1HyMdFRk_OmBFPAEfFj16LEAlQwcHOjMjHjwBX0M8ZikILVpDWm4yeAlhWRQRO3p0VH5aXRU4Y3RUeAwSFTg0eR4mHRdVJA', '', 9999),
  _pl('ofm_wesele', 'Wesele', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=wesele'], 'https://v.wpimg.pl/MjZmLmpwYgs7DzpeXwxvHnhXbgQZVWFIL092T19BfVoiQiMdFRkrB3cYPAEfFilHOx0lQwcHLg40QzwBX0R6WTkOeVxDWntfbAxhWUZOLkdiCHRcXRF-CzkIKlRARX9cPEMmHRdVMA', '', 9999),
  _pl('ofm_hip_hop_ulica', 'Hip-Hop Ulica', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=hip-hop-ulica'], 'https://v.wpimg.pl/MWMyLmpwYjYsGzpeXwxvI29DbgQZVWF1OFt2T19BfWc1ViMdFRkrOmAMPAEfFil6LAklQwcHLjMjVzwBX0IsY39LLllAWn1gKB9hWUJPfHosTHpVXRR-Y3gce18SQHw0f1cmHRdVMA', '', 9999),
  _pl('ofm_rocks', 'Rocks!', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=rocks'], 'https://v.wpimg.pl/YWYwLmpwdjY4FTpeXwx7I3tNbgQZVXV1LFV2T19BaWchWCMdFRk_OnQCPAEfFj16OAclQwcHOjM3WTwBXxE9M2sUeAtCWjxvaE9hWUMWanphT3xfXUQ8NG1BLwkWFDgxaVkmHRdVJA', '', 9999),
  _pl('ofm_classic_metal', 'Classic Metal', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=classic-metal'], 'https://v.wpimg.pl/ODY1LmpwYCU4UzpeXwxtMHsLbgQZVWNmLBN2T19Bf3QhHiMdFRkpKXREPAEfFitpOEElQwcHLCA3HzwBX054IDtTeFwWWnp2OlBhWRRPeWk7B3hfXRR7dmBVfgxDRndybB8mHRdVMg', '', 9999),
  _pl('ofm_piosenki_dla_dz', 'Piosenki dla dzieci', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=piosenki-dla-dzieci'], 'https://v.wpimg.pl/MjVhLmpwYgs3CjpeXwxvHnRSbgQZVWFII0p2T19BfVouRyMdFRkrB3sdPAEfFilHNxglQwcHLg44RjwBX0cuXDUJKlRDWi8LYV9hWUBCdEc3Wn8JXRF0CW4Je1RFEn9fN0YmHRdVMA', '', 9999),
  _pl('ofm_dobranoc', 'Dobranoc', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=dobranoc'], 'https://v.wpimg.pl/OWQ0LmpwYDYwUjpeXwxtI3MKbgQZVWN1JBJ2T19Bf2cpHyMdFRkpOnxFPAEfFit6MEAlQwcHLDM_HjwBX0V4Y2RRfFVFWnxnZFFhWRNEe3poBXQJXRYtMTUGeFwVE3YzZR4mHRdVMg', '', 9999),
  _pl('ofm_rock_ballady', 'Rock Ballady', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=rock-ballady'], 'https://v.wpimg.pl/NWNiLmpwYTYvCzpeXwxsI2xTbgQZVWJ1O0t2T19Bfmc2RiMdFRkoOmMcPAEfFip6LxklQwcHLTMgRzwBXxQoY35eLQtFWnY0KwxhWRROd3osWnsJXU55ZCsIL14SQXs0LEcmHRdVMw', '', 9999),
  _pl('ofm_top_wszech_czas_3', 'Top Wszech Czasów - Hip-Hop PL', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=top-wszech-czasow-hip-hop-pl'], 'https://v.wpimg.pl/ZTljLmpwdTUNCDpeXwx4IE5QbgQZVXZ2GUh2T19BamQURSMdFRk8OUEfPAEfFj55DRolQwcHOTACRDwBXxU8Zl1feghBWj5lCAlhWUQUbXkOWC8OXUA_MFQLLV4TRT9tD0QmHRdVJw', '', 9999),
  _pl('ofm_alt_classic', 'Alt Classic', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=alt-classic'], 'https://v.wpimg.pl/NDc4LmpwYSUCVjpeXwxsMEEObgQZVWJmFhZ2T19BfnQbGyMdFRkoKU5BPAEfFippAkQlQwcHLSANGjwBX0AvcQdSKlpGWn19BlVhWUFOfmlaAnVcXRItfVYCdQkRRnpzWxomHRdVMw', '', 9999),
  _pl('ofm_meloradio', 'Meloradio', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=meloradio'], 'https://v.wpimg.pl/ZjdmLnBudQsFDzpdbQ54HkZXbgcrV3ZIEU92TG1DalocQiMeJxs8B0kYPAItFD5HBR0lQDUFOQ4KQzwCbUBiXQBUfQh7WG4JVQ9hWndNbEdcXnpXbxdpX1EPfg1xFjxdAkM8ACVXJw', '', 9999),
  _pl('ofm_muzyka_do_snu', 'Muzyka Do Snu', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=muzyka-do-snu'], 'https://v.wpimg.pl/NGU0LmpwYSY0UjpeXwxsM3cKbgQZVWJlIBJ2T19BfnctHyMdFRkoKnhFPAEfFipqNEAlQwcHLSM7HjwBXxF3dWEAfVpEWihwNwRhWRRAfGptAXUOXREsJWEEegwTEnoiYR4mHRdVMw', '', 9999),
  _pl('ofm_top_wszech_czas_4', 'Top Wszech Czasów - Polska', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=top-wszech-czasow-polska'], 'https://v.wpimg.pl/ZmQ4LmpwdQwwVjpeXwx4GXMObgQZVXZPJBZ2T19Bal0pGyMdFRk8AHxBPAEfFj5AMEQlQwcHOQk_GjwBXxE7XDQBfVlGWm5aN1ZhWRRPbkAwBS4MXRZuCWgEeQkUQDwJaRomHRdVJw', '', 9999),
  _pl('ofm_ciezkie_brzmien', 'Ciężkie Brzmienia', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=ciezkie-brzmienia'], 'https://v.wpimg.pl/NjgzLmpwYQsGGDpeXwxsHkVAbgQZVWJIElh2T19BflofVSMdFRkoB0oPPAEfFipHBgolQwcHLQ4JVDwBXxIoXlFPf1tJWntaU0phWUMUfkcFTC5ZXUZ3XV4ZLVgSR3hSVFQmHRdVMw', '', 9999),
  _pl('ofm_american_rock', 'American Rock', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=american-rock'], 'https://v.wpimg.pl/MmE2LmpwYgwkUDpeXwxvGWcIbgQZVWFPMBB2T19BfV09HSMdFRkrAGhHPAEfFilAJEIlQwcHLgkrHDwBXxYpXSQGeVRIWn0PJAthWRNFfEB9AC4PXRF9XnBRe10VTn8McxwmHRdVMA', '', 9999),
  _pl('ofm_trance', 'Trance', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=trance'], 'https://v.wpimg.pl/YzMwLmpwdhssFTpeXwx7Dm9NbgQZVXVYOFV2T19BaUo1WCMdFRk_F2ACPAEfFj1XLAclQwcHOh4jWTwBXxRsQ3kSeFgTWjscKxJhWRISald1Fn5UXUU4Qn1EKg4TFTpJfVkmHRdVJA', '', 9999),
  _pl('ofm_classic_rock', 'Classic Rock', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=classic-rock'], 'https://v.wpimg.pl/YTg5LmpwdjUGVzpeXwx7IEUPbgQZVXV2Ehd2T19BaWQfGiMdFRk_OUpAPAEfFj15BkUlQwcHOjAJGzwBXxU8Z1ACL1QWWmA2VFRhWRRPankFAH4LXRQ9bFBTL18VFThsXhsmHRdVJA', '', 9999),
  _pl('ofm_alt_pl', 'Alt PL', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=alt-pl'], 'https://v.wpimg.pl/ZmE4LmpwdQwkVjpeXwx4GWcObgQZVXZPMBZ2T19Bal09GyMdFRk8AGhBPAEfFj5AJEQlQwcHOQkrGjwBX0ZsXnMBL1UTWmNUJwVhWUhAPEAkBHVdXU8_CXRWdV9DRDwMfRomHRdVJw', '', 9999),
  _pl('ofm_polski_rock', 'Polski Rock', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=polski-rock'], 'https://v.wpimg.pl/Mzc5LmpwYhsCVzpeXwxvDkEPbgQZVWFYFhd2T19BfUobGiMdFRkrF05APAEfFilXAkUlQwcHLh4NGzwBX0ArSAYAelkVWikZWg1hWUMTeVdaB3QIXUN4GAVXdVhHTn5NWhsmHRdVMA', '', 9999),
  _pl('ofm_acoustic_vibes', 'Akustyczne Hity', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=acoustic-vibes'], 'https://v.wpimg.pl/MTc5LmpwYjUCVzpeXwxvIEEPbgQZVWF2Fhd2T19BfWQbGiMdFRkrOU5APAEfFil5AkUlQwcHLjANGzwBXxZ7ZQcMfQkUWnVnVwRhWUIVKHlbBnVfXUUvMAUFKVhAFHxjWhsmHRdVMA', '', 9999),
  _pl('ofm_po_jednej_nutce', 'Po Jednej Nutce', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=po-jednej-nutce'], 'https://v.wpimg.pl/NTdkLmpwYTUFCTpeXwxsIEZRbgQZVWJ2EUl2T19BfmQcRCMdFRkoOUkePAEfFip5BRslQwcHLTAKRTwBXxJ9ZwIJflkUWi9tV1NhWRRAeXlcXykMXUZ9ZVwNeF9HE3tjAEUmHRdVMw', '', 9999),
  _pl('ofm_500_heavy_hits', '500 Heavy Hits', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=500-heavy-hits'], 'https://v.wpimg.pl/MjlhLmpwYgsNCjpeXwxvHk5SbgQZVWFIGUp2T19BfVoURyMdFRkrB0EdPAEfFilHDRglQwcHLg4CRjwBX091D1sMdQwSWnsMWF5hWUZAekdVUHVYXREoCw0Oeg4TRH9TDUYmHRdVMA', '', 9999),
  _pl('ofm_muzyka_motywacy', 'Hip-Hop Motywacyjny', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=muzyka-motywacyjna'], 'https://v.wpimg.pl/Y2EyLmpwdlMkGzpeXwx7RmdDbgQZVXUQMFt2T19BaQI9ViMdFRk_X2gMPAEfFj0fJAklQwcHOlYrVzwBXxVvBHUYfV9HWmwHcEhhWRVEOh99GikOXRJtVyNIKF5CTjpTd1cmHRdVJA', '', 9999),
  _pl('ofm_dzien_dobry', 'Dzień Dobry!', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=dzien-dobry'], 'https://v.wpimg.pl/NTI3LmpwYTUoUTpeXwxsIGsJbgQZVWJ2PBF2T19BfmQxHCMdFRkoOWRGPAEfFip5KEMlQwcHLTAnHTwBXxQsMXgAL1pEWnY3KgRhWUlGeXkoVS5bXUd_ZX8EeAlCRHtmfh0mHRdVMw', '', 9999),
  _pl('ofm_summerfreszzz', 'Hity: Wiosna 2026', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=summerfreszzz'], 'https://v.wpimg.pl/M2IwLmpwYlMoFTpeXwxvRmtNbgQZVWEQPFV2T19BfQIxWCMdFRkrX2QCPAEfFikfKAclQwcHLlYnWTwBX0QuBXgReF9GWi5UcE9hWRZPfh8oFHhaXU8pVn9Pf1hIQX5QeVkmHRdVMA', '', 9999),
  _pl('ofm_szum_do_snu', 'Szum', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=szum-do-snu'], 'https://v.wpimg.pl/MjY5LmpwYgs4VzpeXwxvHnsPbgQZVWFILBd2T19BfVohGiMdFRkrB3RAPAEfFilHOEUlQwcHLg43GzwBXxR6C20AeVwSWi4IYVFhWRZDL0c7BChdXRR7CzgAfAsVFX9cYBsmHRdVMA', '', 9999),
  _pl('ofm_hity_na_caly_dz', 'Hity Na Cały Dzień', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=hity-na-caly-dzien'], 'https://v.wpimg.pl/MWYyLmpwYjY4GzpeXwxvI3tDbgQZVWF1LFt2T19BfWchViMdFRkrOnQMPAEfFil6OAklQwcHLjM3VzwBX0YsYDpKfQ8VWnU0a0thWRZOeXpgTXpbXRR1NmBOKFxAFHwxa1cmHRdVMA', '', 9999),
  _pl('ofm_slonce', 'Słońce!', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=slonce'], 'https://v.wpimg.pl/Yzc3LmpwdhsCUTpeXwx7DkEJbgQZVXVYFhF2T19BaUobHCMdFRk_F05GPAEfFj1XAkMlQwcHOh4NHTwBXxRgGQELfggUWjhKUwRhWUESalcCACgMXRZtHwYEL19JETpNVB0mHRdVJA', '', 9999),
  _pl('ofm_radio_zlote_prz', 'Radio Złote Przeboje', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=radio-zlote-przeboje'], 'https://v.wpimg.pl/MGVmLnBuYiY3DzpdbQ5vM3RXbgcrV2FlI092TG1DfXcuQiMeJxsrKnsYPAItFClqNx0lQDUFLiM4QzwCbRZ9dGALf1YjWHl1NFphWiAXdGo3Wy5Ybxd7fjcIe1hyFH0iMEM8ACVXMA', '', 9999),
  _pl('ofm_spokojne_po_pol', 'Spokojne Po Polsku', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=spokojne-po-polsku'], 'https://v.wpimg.pl/ZTExLmpwdTUkGjpeXwx4IGdCbgQZVXZ2MFp2T19BamQ9VyMdFRk8OWgNPAEfFj55JAglQwcHOTArVjwBXxE8N3EeKF9BWj5sdx5hWUJBY3knHn1YXU9iY3dBKFxDQj9ldFYmHRdVJw', '', 9999),
  _pl('ofm_500_rock_hits', '1001 Rock Hits', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=500-rock-hits'], 'https://v.wpimg.pl/MGJjLmpwYiYrCDpeXwxvM2hQbgQZVWFlP0h2T19BfXcyRSMdFRkrKmcfPAEfFilqKxolQwcHLiMkRDwBXxEoIi9fL11JWi8leFhhWRQWKWpyX3hdXUArfytdKA9AQn0lKUQmHRdVMA', '', 9999),
  _pl('ofm_najwieksze_prze', 'Największe Przeboje XX w.', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=najwieksze-przeboje-xx-w'], 'https://v.wpimg.pl/ODUyLmpwYCU0GzpeXwxtMHdDbgQZVWNmIFt2T19Bf3QtViMdFRkpKXgMPAEfFitpNAklQwcHLCA7VzwBX0IqImIae1RCWit3YhxhWRMVeGltSn1eXUB2fWMdLVgREndxZ1cmHRdVMg', '', 9999),
  _pl('ofm_hity_bez_konca', 'Hity Bez Końca', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=hity-bez-konca'], 'https://v.wpimg.pl/ZDYyLmpwdSU4GzpeXwx4MHtDbgQZVXZmLFt2T19BanQhViMdFRk8KXQMPAEfFj5pOAklQwcHOSA3VzwBXxFiITwbKA9EWmtxbEFhWUdGOWlhQHlcXU9qIWsYfQtHQz5ya1cmHRdVJw', '', 9999),
  _pl('ofm_legendy_bluesa', 'Legendy Bluesa', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=legendy-bluesa'], 'https://v.wpimg.pl/YTQ0LmpwdjUwUjpeXwx7IHMKbgQZVXV2JBJ2T19BaWQpHyMdFRk_OXxFPAEfFj15MEAlQwcHOjA_HjwBX0I_ZGEAKl1CWmE2aAJhWUQUOnlpVilUXU87N2JULlgRTjhgZR4mHRdVJA', '', 9999),
  _pl('ofm_ladies_cafe', 'Ladies Cafe', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=ladies-cafe'], 'https://v.wpimg.pl/MDE2LmpwYiUkUDpeXwxvMGcIbgQZVWFmMBB2T19BfXQ9HSMdFRkrKWhHPAEfFilpJEIlQwcHLiArHDwBX0R6dXVULg8TWix0IwZhWUdDfGl8UyhUXRV4IiFRdFxCQn11cxwmHRdVMA', '', 9999),
  _pl('ofm_przeboje_na_cal', 'Przeboje Na Cały Dzień', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=przeboje-na-caly-dzien'], 'https://v.wpimg.pl/ZjU5LmpwdQs0VzpeXwx4HncPbgQZVXZIIBd2T19BalotGiMdFRk8B3hAPAEfFj5HNEUlQwcHOQ47GzwBXxE5X2cFfV9EWmxcYgNhWRJGY0dsAXtbXUA4CzZTel9EFDxfbBsmHRdVJw', '', 9999),
  _pl('ofm_crema_cafe', 'Crema Cafe', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=crema-cafe'], 'https://v.wpimg.pl/YjJkLmpwdgsrCTpeXwx7HmhRbgQZVXVIP0l2T19BaVoyRCMdFRk_B2cePAEfFj1HKxslQwcHOg4kRTwBX0Y_CXgNLl8RWmkJKAlhWRNPPEcoUioMXRJsCy9deAtHEztYLkUmHRdVJA', '', 9999),
  _pl('ofm_the_best_of_pro', 'The Best Of Prog Rock', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=the-best-of-prog-rock'], 'https://v.wpimg.pl/ZDY2LmpwdSU4UDpeXwx4MHsIbgQZVXZmLBB2T19BanQhHSMdFRk8KXRHPAEfFj5pOEIlQwcHOSA3HDwBX0E-dG1TfVgSWjggbVFhWUdOPGk7CngJXUBjcGhXe1QRQD5ybxwmHRdVJw', '', 9999),
  _pl('ofm_praca_chill', 'Praca Chill', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=praca-chill'], 'https://v.wpimg.pl/ODU0LmpwYCU0UjpeXwxtMHcKbgQZVWNmIBJ2T19Bf3QtHyMdFRkpKXhFPAEfFitpNEAlQwcHLCA7HjwBX0cscGxUdF0VWisgZAFhWRMULWk0CXQLXREpdmZWKlhAR3dxYR4mHRdVMg', '', 9999),
  _pl('ofm_giganci_rocka', 'Giganci Rocka', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=giganci-rocka'], 'https://v.wpimg.pl/ZmMyLmpwdQwsGzpeXwx4GW9DbgQZVXZPOFt2T19Bal01ViMdFRk8AGAMPAEfFj5ALAklQwcHOQkjVzwBX0I8XntOeF9IWj9bfh1hWRFPbUB0HC5YXURtXy4deAgVQjwOf1cmHRdVJw', '', 9999),
  _pl('ofm_polski_rock_cla', 'Polski Rock Classic', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=polski-rock-classic'], 'https://v.wpimg.pl/MjRhLmpwYgszCjpeXwxvHnBSbgQZVWFIJ0p2T19BfVoqRyMdFRkrB38dPAEfFilHMxglQwcHLg48RjwBX0N-WzMKKAlHWilaYQxhWUgRfUdqXn1bXRMvWmJcLwwURX9eM0YmHRdVMA', '', 9999),
  _pl('ofm_vox_fm', 'VOX FM', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=vox-fm'], 'https://v.wpimg.pl/Mzg1LmpwYhsGUzpeXwxvDkULbgQZVWFYEhN2T19BfUofHiMdFRkrF0pEPAEfFilXBkElQwcHLh4JHzwBXxN7HFQCdQlDWi4eUgVhWRQVeFcFBn5aXUN6T1QAe18VFH5CUh8mHRdVMA', '', 9999),
  _pl('ofm_chillout', 'Chillout', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=chillout'], 'https://v.wpimg.pl/MzZmLmpwYhs7DzpeXwxvDnhXbgQZVWFYL092T19BfUoiQiMdFRkrF3cYPAEfFilXOx0lQwcHLh40QzwBX090HGgLKl9EWnwcPFVhWUMWLldiD3sLXUYuQzxeL1VCT35MPEMmHRdVMA', '', 9999),
  _pl('ofm_radio_zet', 'Radio ZET', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=radio-zet'], 'https://v.wpimg.pl/OTBjLmpwYDUjCDpeXwxtIGBQbgQZVWN2N0h2T19Bf2Q6RSMdFRkpOW8fPAEfFit5IxolQwcHLDAsRDwBX0csYXRTLVRJWn9nel5hWRVGfXkjCS5eXRN8YHZZe1UUEnZkIUQmHRdVMg', '', 9999),
  _pl('ofm_radio_tok_fm', 'Radio Tok FM', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=radio-tok-fm'], 'https://v.wpimg.pl/MjJlLnBuYgsrDjpdbQ5vHmhWbgcrV2FIP052TG1DfVoyQyMeJxsrB2cZPAItFClHKxwlQDUFLg4kQjwCbUUuD3NZKFZ3WHlacw9hWndDdUdzVHUMbxMuCXlcKQtwF39YL0I8ACVXMA', '', 9999),
  _pl('ofm_rmf24', 'RMF24', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=rmf24'], 'https://v.wpimg.pl/ZmQ0LmpwdQwwUjpeXwx4GXMKbgQZVXZPJBJ2T19Bal0pHyMdFRk8AHxFPAEfFj5AMEAlQwcHOQk_HjwBXxU_C2kBewtDWm5VNQlhWUZGb0AwCSoJXUBjCWRSeAgVQDwJZR4mHRdVJw', '', 9999),
  _pl('ofm_radio_centrum_l', 'Radio Centrum (Lublin)', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=radio-centrum-lublin'], 'https://v.wpimg.pl/N2U3LmpwYVM0UTpeXwxsRncJbgQZVWIQIBF2T19BfgItHCMdFRkoX3hGPAEfFiofNEMlQwcHLVY7HTwBX0Z9UGYDKFQSWnsBMABhWUgTeh83BnhVXUEsUWALeFtDFnlXYh0mHRdVMw', '', 9999),
  _pl('ofm_polskie_radio_k', 'Polskie Radio Kierowców', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=polskie-radio-kierowcow'], 'https://v.wpimg.pl/NGI1LnBuYSYoUzpdbQ5sM2sLbgcrV2JlPBN2TG1DfncxHiMeJxsoKmREPAItFCpqKEElQDUFLSMnHzwCbRF-dXlXKA91WHt2KwdhWnVCK2orVy9cb0wvIXgDeVpwEHolfB88ACVXMw', '', 9999),
  _pl('ofm_fajne_radio', 'Fajne Radio', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=fajne-radio'], 'https://v.wpimg.pl/MWMzLmpwYjYsGDpeXwxvI29AbgQZVWF1OFh2T19BfWc1VSMdFRkrOmAPPAEfFil6LAolQwcHLjMjVDwBXxN0Y39If19CWntif0NhWRUTdXp0Ti8OXUJ_bnwZeA9HQXw0flQmHRdVMA', '', 9999),
  _pl('ofm_radio_nowy_swia', 'Radio Nowy Świat', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=radio-nowy-swiat'], 'https://v.wpimg.pl/MTIxLmpwYjUoGjpeXwxvIGtCbgQZVWF2PFp2T19BfWQxVyMdFRkrOWQNPAEfFil5KAglQwcHLjAnVjwBXxQoMnFBfwlBWnhgfEBhWUdPfHlwHHhbXRN_MipAdVsWTnxmeFYmHRdVMA', '', 9999),
  _pl('ofm_antyradio', 'Antyradio', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=antyradio'], 'https://v.wpimg.pl/YjQ0LmpwdgswUjpeXwx7HnMKbgQZVXVIJBJ2T19BaVopHyMdFRk_B3xFPAEfFj1HMEAlQwcHOg4_HjwBXxFhXGVTdV5FWm0PMwZhWURDPUdpCXlUXUBqW2YJL1lDQDteZR4mHRdVJA', '', 9999),
  _pl('ofm_radio_fest', 'Radio Fest', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=radio-fest'], 'https://v.wpimg.pl/YmYzLnBudgw4GDpdbQ57GXtAbgcrV3VPLFh2TG1DaV0hVSMeJxs_AHQPPAItFD1AOAolQDUFOgk3VDwCbRY8WmkbdV8mWGgIbhxhWnITP0BgHC0LbxRrWD0fflpzTDsLalQ8ACVXJA', '', 9999),
  _pl('ofm_radio_kolor', 'Radio Kolor', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=radio-kolor'], 'https://v.wpimg.pl/MGZjLmpwYiY7CDpeXwxvM3hQbgQZVWFlL0h2T19BfXciRSMdFRkrKncfPAEfFilqOxolQwcHLiM0RDwBX0IscG9SdVsSWishYlNhWUROLmpiUnhcXRIodGtbflhIEX0hOUQmHRdVMA', '', 9999),
  _pl('ofm_radio_kampus', 'Radio Kampus', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=radio-kampus'], 'https://v.wpimg.pl/ODZkLmpwYCU7CTpeXwxtMHhRbgQZVWNmL0l2T19Bf3QiRCMdFRkpKXcePAEfFitpOxslQwcHLCA0RTwBXxR3dWxfKQlGWi0mYg1hWUZBK2k4DSoIXUMpJjhfeQgTQndyPkUmHRdVMg', '', 9999),
  _pl('ofm_czworka_polskie', 'Czwórka', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=czworka-polskie-radio'], 'https://v.wpimg.pl/YTNkLnBudjUvCTpdbQ57IGxRbgcrV3V2O0l2TG1DaWQ2RCMeJxs_OWMePAItFD15LxslQDUFOjAgRTwCbUBqZn4KdAggWGFjfg9hWiAWaHl3CX9WbxZtYihefldzTThnKkU8ACVXJA', '', 9999),
  _pl('ofm_radio_357', 'Radio 357', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=radio-357'], 'https://v.wpimg.pl/ZDc5LmpwdSUCVzpeXwx4MEEPbgQZVXZmFhd2T19BanQbGiMdFRk8KU5APAEfFj5pAkUlQwcHOSANGzwBX0E4fFAMfglGWmpzVgVhWRNAb2laU3RaXUVpfAIBegsVRz5zWhsmHRdVJw', '', 9999),
  _pl('ofm_polskie_radio_2', 'Polskie Radio 24', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=polskie-radio-24'], 'https://v.wpimg.pl/YTA3LnBudjUgUTpdbQ57IGMJbgcrV3V2NBF2TG1DaWQ5HCMeJxs_OWxGPAItFD15IEMlQDUFOjAvHTwCbU1rbSUALlomWGhjcwthWiRMYXl4AC8Kb0FhZnkGfg1xTDhkdh08ACVXJA', '', 9999),
  _pl('ofm_radio_afera', 'Radio Afera', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=radio-afera'], 'https://v.wpimg.pl/NGQ2LmpwYSYwUDpeXwxsM3MIbgQZVWJlJBB2T19BfncpHSMdFRkoKnxHPAEfFipqMEIlQwcHLSM_HDwBX0J6cmQCKgxCWi0jZARhWUlCeGowV3hdXUB6I2MKeVRBFXojZxwmHRdVMw', '', 9999),
  _pl('ofm_chillizet', 'Chillizet', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=chillizet'], 'https://v.wpimg.pl/NmY1LmpwYQw4UzpeXwxsGXsLbgQZVWJPLBN2T19Bfl0hHiMdFRkoAHREPAEfFipAOEElQwcHLQk3HzwBX08qWD8CdFwVWi9ZPAFhWUMTd0BhUnUMXUF8WjxVdFwUFngLbB8mHRdVMw', '', 9999),
  _pl('ofm_polskie_radio_d', 'Polskie Radio Dzieciom', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=polskie-radio-dzieciom'], 'https://v.wpimg.pl/NzY3LnBuYRs4UTpdbQ5sDnsJbgcrV2JYLBF2TG1DfkohHCMeJxsoF3RGPAItFCpXOEMlQDUFLR43HTwCbUEqHmxWKA90WHlIOwZhWiMXLFc4By1eb0V3STpWfF4jQnlMbh08ACVXMw', '', 9999),
  _pl('ofm_polskie_radio_d_1', 'Polskie Radio dla Zagranicy', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=polskie-radio-dla-zagranicy'], 'https://v.wpimg.pl/NjQ3LnBuYQswUTpdbQ5sHnMJbgcrV2JIJBF2TG1DflopHCMeJxsoB3xGPAItFCpHMEMlQDUFLQ4_HTwCbRF2C2ZWf1ojWHdcZAJhWnZAKEdoCilZbxZ2C2QLfQ91TXheZh08ACVXMw', '', 9999),
  _pl('ofm_radio_pogoda', 'Radio Pogoda', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=radio-pogoda'], 'https://v.wpimg.pl/NmRkLmpwYQwzCTpeXwxsGXBRbgQZVWJPJ0l2T19Bfl0qRCMdFRkoAH8ePAEfFipAMxslQwcHLQk8RTwBXxF8VDdafVoVWn5cZghhWRJDdkAwCildXUYqWzEPdA5EEngJNkUmHRdVMw', '', 9999),
  _pl('ofm_rock_radio', 'Rock Radio', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=rock-radio'], 'https://v.wpimg.pl/OTIyLmpwYDUoGzpeXwxtIGtDbgQZVWN2PFt2T19Bf2QxViMdFRkpOWQMPAEfFit5KAklQwcHLDAnVzwBXxF9ZHBOeAtIWillKBhhWUVHLHkrGn5YXRF6bSscLVRAFnZme1cmHRdVMg', '', 9999),
  _pl('ofm_rmf_classic', 'RMF Classic', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=rmf-classic'], 'https://v.wpimg.pl/NDBlLmpwYSUjDjpeXwxsMGBWbgQZVWJmN052T19BfnQ6QyMdFRkoKW8ZPAEfFippIxwlQwcHLSAsQjwBX0F2cCNceV9GWipyJg1hWREUfWl7CHpeXU8tISAPfFUTRnp0J0ImHRdVMw', '', 9999),
  _pl('ofm_akademickie_rad', 'Akademickie Radio Luz', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=akademickie-radio-luz'], 'https://v.wpimg.pl/ZTE4LmpwdTUkVjpeXwx4IGcObgQZVXZ2MBZ2T19BamQ9GyMdFRk8OWhBPAEfFj55JEQlQwcHOTArGjwBX0ZiMCQAe10UWmlgd1dhWUAVPHl8DH8IXUdvYH1VfQ8RET9lfRomHRdVJw', '', 9999),
  _pl('ofm_polish_radio_lo', 'Polish Radio London', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=polish-radio-london'], 'https://v.wpimg.pl/MWY1LnBuYjY4UzpdbQ5vI3sLbgcrV2F1LBN2TG1DfWchHiMeJxsrOnREPAItFCl6OEElQDUFLjM3HzwCbUcuY2kBKQohWHRmblBhWnsQLnpgAHkKb0IsZWoHKA8kQ3wxbB88ACVXMA', '', 9999),
  _pl('ofm_deszcz', 'Deszcz', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=deszcz'], 'https://v.wpimg.pl/N2QyLmpwYVMwGzpeXwxsRnNDbgQZVWIQJFt2T19BfgIpViMdFRkoX3wMPAEfFiofMAklQwcHLVY_VzwBX0d3BGBJKV9FWnxTYBphWUMWLB9pGHoOXUR5UWNIKlRIEnlWY1cmHRdVMw', '', 9999),
  _pl('ofm_radio_chopin', 'Radio Chopin', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=radio-chopin'], 'https://v.wpimg.pl/MjUyLnBuYgs0GzpdbQ5vHndDbgcrV2FIIFt2TG1DfVotViMeJxsrB3gMPAItFClHNAklQDUFLg47VzwCbUV6WzAde18hWHhcZxphWntNfEc0TS1Zb0YpWTdIfAsnTH9fZ1c8ACVXMA', '', 9999),
  _pl('ofm_polskie_radio_d_2', 'Polskie Radio dla Ukrainy', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=polskie-radio-dla-ukrainy'], 'https://v.wpimg.pl/ZTNkLnBudTUvCTpdbQ54IGxRbgcrV3Z2O0l2TG1DamQ2RCMeJxs8OWMePAItFD55LxslQDUFOTAgRTwCbUBtMHdfKQ8kWG1sKA9hWnJBbnksXn5Xb0FrMHlaKQ1wQD9nKkU8ACVXJw', '', 9999),
  _pl('ofm_radio_rockserwi', 'Radio Rockserwis FM', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=radio-rockserwis-fm'], 'https://v.wpimg.pl/OTM0LmpwYDUsUjpeXwxtIG8KbgQZVWN2OBJ2T19Bf2Q1HyMdFRkpOWBFPAEfFit5LEAlQwcHLDAjHjwBX0UrYCwAfFRHWn02elFhWUARLnl1AHhaXRItbXQCe1hCRHZneR4mHRdVMg', '', 9999),
  _pl('ofm_radio_akadera', 'Radio Akadera', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=radio-akadera'], 'https://v.wpimg.pl/YzAzLmpwdhsgGDpeXwx7DmNAbgQZVXVYNFh2T19BaUo5VSMdFRk_F2wPPAEfFj1XIAolQwcHOh4vVDwBX05sTnAcdFxGWj0ecxthWUQTO1d4GykOXRU_QidIf1VIRTpKclQmHRdVJA', '', 9999),
  _pl('ofm_radio_piekary', 'Radio Piekary', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=radio-piekary'], 'https://v.wpimg.pl/MzU2LnBuYhs0UDpdbQ5vDncIbgcrV2FYIBB2TG1DfUotHSMeJxsrF3hHPAItFClXNEIlQDUFLh47HDwCbRcvSGwGdF5xWHscYAZhWiZNelc3B3tbb0MvTWwAelhzR35PYxw8ACVXMA', '', 9999),
  _pl('ofm_eska2', 'ESKA2', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=eska2'], 'https://v.wpimg.pl/MmRiLmpwYgwzCzpeXwxvGXBTbgQZVWFPJ0t2T19BfV0qRiMdFRkrAH8cPAEfFilAMxklQwcHLgk8RzwBXxEvWGpcewhHWntUa1thWUFCdEAzUXRbXUEpW2BaLglHR38JMEcmHRdVMA', '', 9999),
  _pl('ofm_muzyka_na_dobry', 'Muzyka na dobry dzień', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=muzyka-na-dobry-dzien'], 'https://v.wpimg.pl/OGEzLmpwYCYkGDpeXwxtM2dAbgQZVWNlMFh2T19Bf3c9VSMdFRkpKmgPPAEfFitqJAolQwcHLCMrVDwBX08tIXZOKlhIWn50dEthWUJAeGp8H3oJXRMqIycZflpAFncmdlQmHRdVMg', '', 9999),
  _pl('ofm_eskarock', 'EskaRock', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=eskarock'], 'https://v.wpimg.pl/ZTJlLmpwdTUrDjpeXwx4IGhWbgQZVXZ2P052T19BamQyQyMdFRk8OWcZPAEfFj55KxwlQwcHOTAkQjwBX0VrYHwJeltJWjllKV1hWUISbXlzCX4OXU84NyxUeVUTQD9mL0ImHRdVJw', '', 9999),
  _pl('ofm_mistrzowie_gita', 'Mistrzowie Gitary', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=mistrzowie-gitary'], 'https://v.wpimg.pl/NGEyLmpwYSYkGzpeXwxsM2dDbgQZVWJlMFt2T19Bfnc9ViMdFRkoKmgMPAEfFipqJAklQwcHLSMrVzwBX0N6IidMf1UWWipyIUBhWUVDKGp9HShfXU9-ciRBdAgSRHomd1cmHRdVMw', '', 9999),
  _pl('ofm_ognisko', 'Ognisko', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=ognisko'], 'https://v.wpimg.pl/YzA1LmpwdhsgUzpeXwx7DmMLbgQZVXVYNBN2T19BaUo5HiMdFRk_F2xEPAEfFj1XIEElQwcHOh4vHzwBX0NrSnYEeF5BWm0YcwVhWUJOa1d5AnReXRM9SHlVKVgURzpKdB8mHRdVJA', '', 9999),
  _pl('ofm_szum_morza', 'Szum morza', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=szum-morza'], 'https://v.wpimg.pl/MWY3LmpwYjY4UTpeXwxvI3sJbgQZVWF1LBF2T19BfWchHCMdFRkrOnRGPAEfFil6OEMlQwcHLjM3HTwBX0J4bjwLKlVHWi5vagBhWRJPfHo4UHVfXRR5bj0EdAxAEXwxbh0mHRdVMA', '', 9999),
  _pl('ofm_spiew_ptakow', 'Śpiew ptaków', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=spiew-ptakow'], 'https://v.wpimg.pl/MDBhLmpwYiUjCjpeXwxvMGBSbgQZVWFmN0p2T19BfXQ6RyMdFRkrKW8dPAEfFilpIxglQwcHLiAsRjwBXxV7c3FcLVtAWil3IAphWRVHK2l6WSoLXU4sJyBYflwWFX10I0YmHRdVMA', '', 9999),
  _pl('ofm_odglosy_natury_', 'Odgłosy natury', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=odglosy-natury-do-snu'], 'https://v.wpimg.pl/MWFjLmpwYjYnCDpeXwxvI2RQbgQZVWF1M0h2T19BfWc-RSMdFRkrOmsfPAEfFil6JxolQwcHLjMoRDwBX04uYSUOKAlGWi9hflJhWRRHK3okXSheXRMrZXcLdVlIR3w2JUQmHRdVMA', '', 9999),
  _pl('ofm_radiowroclawkul', 'Radio Wrocław Kultura', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=radiowroclawkultura'], 'https://v.wpimg.pl/NDJmLmpwYSUrDzpeXwxsMGhXbgQZVWJmP092T19BfnQyQiMdFRkoKWcYPAEfFippKx0lQwcHLSAkQzwBX0AtdC9afV9JWnt1clhhWUBEfmkrWHULXRMtJXkMe15GFnp2LEMmHRdVMw', '', 9999),
  _pl('ofm_idzie_burza', 'Idzie burza', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=idzie-burza'], 'https://v.wpimg.pl/NzQ5LmpwYRswVzpeXwxsDnMPbgQZVWJYJBd2T19BfkopGiMdFRkoF3xAPAEfFipXMEUlQwcHLR4_GzwBXxZ2STcMelxBWipIZFNhWUlPKldoAigOXUR2G2lUeFhHFHlOaBsmHRdVMw', '', 9999),
  _pl('ofm_radiowroclaw', 'Radio Wrocław', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=radiowroclaw'], 'https://v.wpimg.pl/MzBmLnBuYhsjDzpdbQ5vDmBXbgcrV2FYN092TG1DfUo6QiMeJxsrF28YPAItFClXIx0lQDUFLh4sQzwCbRErHHoPe1h0WHRNc1lhWnZHfVd7DHVYb0d0HnAMKlZ0RX5KJEM8ACVXMA', '', 9999),
  _pl('ofm_radioram', 'Radio RAM', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=radioram'], 'https://v.wpimg.pl/YWJhLmpwdjYrCjpeXwx7I2hSbgQZVXV1P0p2T19BaWcyRyMdFRk_OmcdPAEfFj16KxglQwcHOjMkRjwBX09hZX4LdV8WWmg0cglhWRZGOnpzCSlfXRY7NnMKLl5AEjg1K0YmHRdVJA', '', 9999),
  _pl('ofm_radio_krakow', 'Radio Kraków', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=radio-krakow'], 'https://v.wpimg.pl/ZmYwLmpwdQw4FTpeXwx4GXtNbgQZVXZPLFV2T19Bal0hWCMdFRk8AHQCPAEfFj5AOAclQwcHOQk3WTwBXxZiX29FelVJWm4JbkdhWURAPEBgRHQJXU45X2oSeQsTRzwLaVkmHRdVJw', '', 9999),
  _pl('ofm_radio_krakow_ku', 'Radio Kraków Kultura', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=radio-krakow-kultura'], 'https://v.wpimg.pl/NmNlLmpwYQwvDjpeXwxsGWxWbgQZVWJPO052T19Bfl02QyMdFRkoAGMZPAEfFipALxwlQwcHLQkgQjwBX0N-D3tUeFlIWn0JfAhhWUlBfUAsWn1dXUR3XCtbfQtHRngOK0ImHRdVMw', '', 9999),
  _pl('ofm_same_przeboje', 'Same Przeboje', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=same-przeboje'], 'https://v.wpimg.pl/Zjg3LmpwdQsGUTpeXwx4HkUJbgQZVXZIEhF2T19BalofHCMdFRk8B0pGPAEfFj5HBkMlQwcHOQ4JHTwBX0VsXlQHeVhEWjgOAwVhWRYTPkcFB3RcXRZuXQVSKlVHEzxSUB0mHRdVJw', '', 9999),
  _pl('ofm_off_radio_krako', 'Off Radio Kraków', 'openfm', 128, ['https://getradio.reconv.pl/openfm?s=off-radio-krakow'], 'https://v.wpimg.pl/MDNmLmpwYiUvDzpeXwxvMGxXbgQZVWFmO092T19BfXQ2QiMdFRkrKWMYPAEfFilpLx0lQwcHLiAgQzwBX0Z5cnoML1sWWn0ieVVhWUUULml2Wi4PXRN5JStefAhARX13KEMmHRdVMA', '', 9999),
  _pl('rmf_praca', 'RMF w Pracy', 'pop,hits', 128, ['https://rs9-krk2-cyfronet.rmfstream.pl/rmf_w_pracy'], '', '', 9999),
  _pl('rmf_impreza', 'RMF Party (Impreza)', 'dance,electronic,hits', 128, ['https://rs9-krk2-cyfronet.rmfstream.pl/rmf_party'], '', '', 9999),
  _pl('rmf_80s', 'RMF 80s', 'retro,80s', 128, ['https://rs9-krk2-cyfronet.rmfstream.pl/rmf_80s'], '', '', 9999),
  _pl('rmf_90s', 'RMF 90s', 'retro,90s', 128, ['https://rs9-krk2-cyfronet.rmfstream.pl/rmf_90s'], '', '', 9999),
  _pl('rmf_hiphop', 'RMF Hip Hop', 'hip-hop,rap', 128, ['https://rs9-krk2-cyfronet.rmfstream.pl/rmf_hip_hop'], '', '', 9999),
  _pl('eska_rap', 'Eska RAP / TRAP', 'hip-hop,rap,trap', 128, ['https://ic2.smcdn.pl/6240-1.aac', 'https://ic1.smcdn.pl/6240-1.aac'], 'https://www.eska.pl/favicon.ico', '', 9999),
  _pl('rmf_rock', 'RMF Polski Rock', 'rock,polskie', 128, ['https://rs9-krk2-cyfronet.rmfstream.pl/rmf_polski_rock'], '', '', 9999),
  _pl('rmf_poplista', 'RMF Poplista (Top)', 'pop,hits', 128, ['https://rs9-krk2-cyfronet.rmfstream.pl/rmf_poplista'], '', '', 9999),
  _pl('rmf_love', 'RMF Love (Spokojne)', 'chillout,ballads', 128, ['https://rs9-krk2-cyfronet.rmfstream.pl/rmf_love'], '', '', 9999),
].filter((station) => station.streamCandidates.length > 0)
const failedImageUrls = new Set()
const MIX_PATTERN = /\b(mix|mixtape|megamix|nonstop|non[ -]stop)\b/i
const LIVE_PATTERN = /\b(live|concert|show)\b/i
const COMPILATION_PATTERN = /\b(playlist|compilation|full album|full mixtape|dj set|type beat|best of|greatest hits|składanka|full ep|full lp|\d+\s*(songs?|tracks?|piosenek|hitów|utworów))\b/i
const NON_MUSIC_PATTERN = /\b(gameplay|game|review|tutorial|how[ -]to|vlog|trailer|interview|podcast|episode|unboxing|reaction|challenge|prank|documentary|film|movie|gotowanie|przepis|recenzja|zgadnij|quiz|po bicie|rozpoznaj|test wiedzy|który to|odgadnij|trivia|challenge|ranking top|top \d+|#\d)\b/i

const FILTER_TYPES = [
  { id: 'track', label: 'Utwór' },
  { id: 'mix', label: 'Mix / Mixtape' },
  { id: 'live', label: 'Live / Koncert' },
  { id: 'compilation', label: 'Składanka' },
]

const FILTER_LANGUAGES = [
  { id: 'pl', label: '🇵🇱 PL', query: 'polskie' },
  { id: 'en', label: '🇺🇸 EN', query: 'english' },
  { id: 'es', label: '🇪🇸 ES', query: 'español' },
  { id: 'fr', label: '🇫🇷 FR', query: 'français' },
  { id: 'de', label: '🇩🇪 DE', query: 'deutsch' },
  { id: 'it', label: '🇮🇹 IT', query: 'italiano' },
  { id: 'ru', label: '🇷🇺 RU', query: 'русский' },
]

const FILTER_GENRES = [
  { id: 'hiphop',     label: 'Hip-Hop',     query: 'hip-hop' },
  { id: 'rap',        label: 'Rap',          query: 'rap' },
  { id: 'trap',       label: 'Trap',         query: 'trap' },
  { id: 'drill',      label: 'Drill',        query: 'drill' },
  { id: 'pop',        label: 'Pop',          query: 'pop' },
  { id: 'rnb',        label: 'R&B / Soul',   query: 'r&b soul' },
  { id: 'discopolo',  label: 'Disco Polo',   query: 'disco polo' },
  { id: 'biesiadna',  label: 'Biesiadna',    query: 'muzyka biesiadna' },
  { id: 'rock',       label: 'Rock',         query: 'rock' },
  { id: 'metal',      label: 'Metal',        query: 'metal' },
  { id: 'edm',        label: 'EDM',          query: 'electronic dance music' },
  { id: 'reggae',     label: 'Reggae',       query: 'reggae' },
  { id: 'reggaeton',  label: 'Reggaeton',    query: 'reggaeton' },
  { id: 'jazz',       label: 'Jazz',         query: 'jazz' },
  { id: 'classical',  label: 'Klasyczna',    query: 'classical music' },
  { id: 'afrobeats',  label: 'Afrobeats',    query: 'afrobeats' },
]

const FILTER_ERAS = [
  { id: 'all',     label: 'Wszystkie' },
  { id: 'retro',   label: 'Lata 90.' },
  { id: 'classic', label: '2000–2010' },
  { id: 'tens',    label: '2010–2020' },
  { id: 'new',     label: 'Po 2020' },
]

const FILTER_DURATIONS = [
  { id: 'all',    label: 'Wszystkie' },
  { id: 'short',  label: 'Do 3 min',  max: 3 * 60 },
  { id: 'medium', label: '3–6 min',   min: 3 * 60, max: 6 * 60 },
  { id: 'long',   label: '6–12 min',  min: 6 * 60, max: 12 * 60 },
  { id: 'xlong',  label: '12+ min',   min: 12 * 60 },
]

const RADIO_GENRES = [
  { id: 'all',         label: 'Wszystkie' },
  { id: 'pop',         label: 'Pop',        tags: ['pop'] },
  { id: 'rock',        label: 'Rock',       tags: ['rock', 'alternative'] },
  { id: 'hiphop',      label: 'Hip-Hop',    tags: ['hip-hop', 'hiphop', 'rap', 'urban'] },
  { id: 'electronic',  label: 'Electronic', tags: ['electronic', 'dance', 'edm', 'techno', 'house', 'trance'] },
  { id: 'rnb',         label: 'R&B',        tags: ['rnb', 'r&b', 'soul', 'urban'] },
  { id: 'jazz',        label: 'Jazz',       tags: ['jazz', 'blues'] },
  { id: 'classical',   label: 'Klasyczna',  tags: ['classical', 'classic'] },
  { id: 'oldies',      label: 'Oldies',     tags: ['oldies', 'retro', '80s', '90s'] },
  { id: 'news',        label: 'Info / Talk', tags: ['news', 'talk', 'speech', 'information', 'informacje'] },
]

const DEFAULT_FILTERS = {
  types: ['track'],
  languages: [],
  genres: [],
  era: 'all',
  duration: 'all',
}

const ERA_DATE_RANGES = {
  retro:   { publishedAfter: '1990-01-01T00:00:00Z', publishedBefore: '2000-01-01T00:00:00Z' },
  classic: { publishedAfter: '2000-01-01T00:00:00Z', publishedBefore: '2010-01-01T00:00:00Z' },
  tens:    { publishedAfter: '2010-01-01T00:00:00Z', publishedBefore: '2020-01-01T00:00:00Z' },
  new:     { publishedAfter: '2021-01-01T00:00:00Z' },
}

function buildFilteredQuery(filters) {
  const parts = []

  if (filters.genres.length > 0) {
    parts.push(...filters.genres.map((id) => FILTER_GENRES.find((g) => g.id === id)?.query).filter(Boolean))
  }
  if (filters.languages.length > 0) {
    parts.push(...filters.languages.map((id) => FILTER_LANGUAGES.find((l) => l.id === id)?.query).filter(Boolean))
  }
  const hasPL = filters.languages.includes('pl')
  const isPolishGenre = ['discopolo', 'biesiadna'].some((g) => filters.genres.includes(g))
  if (hasPL && !isPolishGenre) parts.push('polskie')

  // Era keywords only for eras where API date filtering is less reliable
  if (filters.era === 'retro') parts.push('lata 90 oldschool retro classics')
  else if (filters.era === 'classic') parts.push('klasyki 2000s hits')
  else if (filters.era === 'tens') parts.push('2010s hits')
  // 'new' uses publishedAfter only — no keywords needed

  if (parts.length === 0) parts.push('muzyka')

  const isSpecificGenre = ['discopolo', 'biesiadna', 'classical', 'jazz', 'reggae'].some((g) => filters.genres.includes(g))
  const suffixes = isSpecificGenre
    ? ['piosenka', 'hit', 'najlepsze', '']
    : ['official audio', 'official video', 'single', 'lyric video']
  const suffix = suffixes[Math.floor(Math.random() * suffixes.length)]
  if (suffix) parts.push(suffix)

  return parts.join(' ')
}

function getEraDateRange(era) {
  return ERA_DATE_RANGES[era] || {}
}

function loadSavedFilters() {
  try {
    const raw = localStorage.getItem('hiphop-player-trackfilters')
    if (!raw) return DEFAULT_FILTERS
    return { ...DEFAULT_FILTERS, ...JSON.parse(raw) }
  } catch { return DEFAULT_FILTERS }
}

function applyFilters(items, filters) {
  return items.filter((item) => {
    if (!item?.title || !item?.id) return false
    const title = item.title
    const secs = item.seconds || 0
    if (secs > 90 * 60) return false

    const isMix = MIX_PATTERN.test(title)
    const isLive = LIVE_PATTERN.test(title)
    const isCompilation = COMPILATION_PATTERN.test(title)
    const isTrack = !isMix && !isLive && !isCompilation

    if (isTrack && !filters.types.includes('track')) return false
    if (isMix && !filters.types.includes('mix')) return false
    if (isLive && !filters.types.includes('live')) return false
    if (isCompilation && !filters.types.includes('compilation')) return false

    // Heurystyka: jeśli tryb tylko "utwór" i brak wyboru długości, odrzuć filmy >12min (prawdopodobne składanki bez tagu)
    const onlyTrack = filters.types.includes('track') && !filters.types.includes('compilation') && !filters.types.includes('mix')
    if (onlyTrack && filters.duration === 'all' && secs > 12 * 60) return false

    const dur = filters.duration
    if (dur === 'short'  && secs > 3 * 60) return false
    if (dur === 'medium' && secs > 0 && (secs < 3 * 60 || secs > 6 * 60)) return false
    if (dur === 'long'   && secs > 0 && (secs < 6 * 60 || secs > 12 * 60)) return false
    if (dur === 'xlong'  && secs > 0 && secs < 12 * 60) return false

    return true
  })
}

function buildRadioSearchUrl(base, query) {
  const params = new URLSearchParams({
    hidebroken: 'true',
    order: 'votes',
    reverse: 'true',
    ...query,
  })

  return `${base}${radioSearchEndpoint}?${params.toString()}`
}

async function fetchStationsFromMirrors(query) {
  for (const base of radioApiBases) {
    try {
      const response = await fetch(buildRadioSearchUrl(base, query))

      if (!response.ok) {
        continue
      }

      const data = await response.json()

      if (Array.isArray(data)) {
        return data
      }
    } catch {
      // Try next mirror.
    }
  }

  return []
}

function loadStoredFavorites() {
  const raw = localStorage.getItem('hiphop-player-favorites')

  if (!raw) {
    return []
  }

  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((item) => item && typeof item === 'object' && item.key) : []
  } catch {
    return []
  }
}

function normalizeStation(station) {
  const streamCandidates = dedupeById(
    [station.urlResolved, station.url, station.url_resolved, station.url]
      .map(sanitizeRuntimeUrl)
      .filter(Boolean)
      .map((url) => ({ id: url, url })),
  ).map((entry) => entry.url)

  if (streamCandidates.length === 0) {
    return null
  }

  return {
    id: station.stationuuid,
    name: station.name,
    country: station.country || 'Online',
    countryCode: station.countrycode || '',
    votes: Number(station.votes || 0),
    codec: station.codec,
    bitrate: station.bitrate,
    tags: station.tags,
    homepage: sanitizeRuntimeUrl(station.homepage),
    url: streamCandidates[0],
    streamCandidates,
    favicon: sanitizeRuntimeUrl(station.favicon),
    lastSong: station.lastsong || '',
  }
}

function dedupeStations(items) {
  const map = new Map()

  for (const station of items) {
    const key = `${(station.name || '').trim().toLowerCase()}|${station.countryCode || ''}`
    const existing = map.get(key)

    if (!existing || station.votes > existing.votes) {
      map.set(key, station)
    }
  }

  return Array.from(map.values())
}

function normalizeStationFamilyName(name) {
  return (name || '')
    .toLowerCase()
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .replace(/\b\d{2,3}\s*(kbps|k)\b/gi, ' ')
    .replace(/\b(aac|mp3|ogg|hls|stream)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function sortStationsByFamily(items) {
  return [...items].sort((left, right) => {
    const leftIsVibe = (left.name || '').toLowerCase().replace(/[\s-]/g, '') === 'vibefm'
    const rightIsVibe = (right.name || '').toLowerCase().replace(/[\s-]/g, '') === 'vibefm'
    if (leftIsVibe && !rightIsVibe) return -1
    if (!leftIsVibe && rightIsVibe) return 1

    const leftFamily = normalizeStationFamilyName(left.name)
    const rightFamily = normalizeStationFamilyName(right.name)
    const familyCompare = leftFamily.localeCompare(rightFamily, 'pl')

    if (familyCompare !== 0) {
      return familyCompare
    }

    const votesCompare = (Number(right.votes) || 0) - (Number(left.votes) || 0)
    if (votesCompare !== 0) {
      return votesCompare
    }

    return (left.name || '').localeCompare(right.name || '', 'pl')
  })
}

function buildStationPlaybackCandidates(station, allStations) {
  if (!station) {
    return {
      entries: [],
      primaryCount: 0,
    }
  }

  const familyName = normalizeStationFamilyName(station.name)
  const primaryCandidates = (station.streamCandidates || []).slice(0, 3)
  const siblingStations = allStations
    .filter((entry) => entry.id !== station.id)
    .filter((entry) => normalizeStationFamilyName(entry.name) === familyName)
    .filter((entry) => !station.countryCode || entry.countryCode === station.countryCode)
    .sort((left, right) => {
      const leftHas128 = /\b128\b|128kbps/i.test(left.name || '')
      const rightHas128 = /\b128\b|128kbps/i.test(right.name || '')

      if (leftHas128 !== rightHas128) {
        return rightHas128 ? 1 : -1
      }

      const bitrateCompare = (Number(right.bitrate) || 0) - (Number(left.bitrate) || 0)
      if (bitrateCompare !== 0) {
        return bitrateCompare
      }

      return (Number(right.votes) || 0) - (Number(left.votes) || 0)
    })

  return {
    entries: dedupeById(
      [
        ...(primaryCandidates.map((url) => ({ id: url, url, label: station.name, isPrimary: true }))),
        ...siblingStations.flatMap((entry) =>
          (entry.streamCandidates || []).map((url) => ({
            id: url,
            url,
            label: entry.name,
            isPrimary: false,
          })),
        ),
      ],
    ),
    primaryCount: primaryCandidates.length,
  }
}

function pickPreferredStation(stations, previousStation) {
  if (previousStation?.id) {
    const same = stations.find((station) => station.id === previousStation.id)
    if (same) {
      return same
    }
  }

  const vibe = stations.find((station) => station.name?.toLowerCase().includes('vibefm'))
  if (vibe) {
    return vibe
  }

  return stations[0] ?? null
}

function dedupeById(items) {
  return items.filter((item, index, list) => list.findIndex((entry) => entry.id === item.id) === index)
}

function filterPlayableTracks(items) {
  return items.filter((item) => {
    if (!item?.title || !item?.id) return false
    if (item.seconds > 0 && item.seconds < 75) return false
    if (item.seconds > 90 * 60) return false
    if (NON_MUSIC_PATTERN.test(item.title)) return false
    return true
  })
}

function spreadByAuthor(tracks) {
  if (tracks.length <= 2) return tracks
  const byAuthor = new Map()
  for (const t of tracks) {
    const key = (t.author || '').toLowerCase().trim()
    if (!byAuthor.has(key)) byAuthor.set(key, [])
    byAuthor.get(key).push(t)
  }
  const queues = shuffleArray(Array.from(byAuthor.values()))
  const result = []
  while (queues.some((q) => q.length > 0)) {
    for (const q of queues) {
      if (q.length > 0) result.push(q.shift())
    }
  }
  return result
}

function loadHistory() {
  try {
    const raw = localStorage.getItem('hiphop-player-history')
    if (!raw) return []
    const cutoff = Date.now() - 2 * 24 * 60 * 60 * 1000
    return JSON.parse(raw).filter((e) => e?.ts > cutoff && e?.track?.id)
  } catch { return [] }
}

function saveHistory(entries) {
  try {
    localStorage.setItem('hiphop-player-history', JSON.stringify(entries.slice(0, 40)))
  } catch {}
}

function countryFlagEmoji(countryCode) {
  if (!countryCode || countryCode.length !== 2) {
    return 'FM'
  }

  return countryCode
    .toUpperCase()
    .split('')
    .map((char) => String.fromCodePoint(127397 + char.charCodeAt(0)))
    .join('')
}

const countryRegionNames = typeof Intl !== 'undefined' && typeof Intl.DisplayNames === 'function'
  ? new Intl.DisplayNames(['pl', 'en'], { type: 'region' })
  : null

function formatCountryCodeLabel(countryCode) {
  const code = String(countryCode || '').trim().toUpperCase()
  if (!/^[A-Z]{2}$/.test(code)) return code
  try {
    const regionName = countryRegionNames?.of(code)
    if (!regionName || regionName.toUpperCase() === code) return code
    return `${code} (${regionName})`
  } catch {
    return code
  }
}

function formatCountryOptionLabel(countryCode) {
  const code = String(countryCode || '').trim().toUpperCase()
  if (!/^[A-Z]{2}$/.test(code)) return code
  return `${countryFlagEmoji(code)} ${formatCountryCodeLabel(code)}`
}

function getCountryFlagImageUrl(countryCode) {
  const code = String(countryCode || '').trim().toLowerCase()
  if (!/^[a-z]{2}$/.test(code)) return ''
  return `https://flagcdn.com/24x18/${code}.png`
}

function getTvChannelCountryCodes(channel) {
  const fromArray = Array.isArray(channel?.countryCodes) ? channel.countryCodes : []
  const fromSingle = String(channel?.country || '')
    .toUpperCase()
    .split(/[\s,;|/]+/)
    .map((token) => token.trim())
    .filter(Boolean)

  return [...new Set([...fromArray, ...fromSingle])].filter((code) => /^[A-Z]{2}$/.test(code))
}

function weatherIcon(code) {
  if (code === 0) return '☀️'
  if (code <= 2) return '🌤️'
  if (code === 3) return '☁️'
  if (code <= 48) return '🌫️'
  if (code <= 55) return '🌦️'
  if (code <= 65) return '🌧️'
  if (code <= 77) return '❄️'
  if (code <= 82) return '🌦️'
  if (code <= 86) return '❄️'
  return '⛈️'
}

function formatSeconds(value) {
  const safeValue = Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0
  const minutes = Math.floor(safeValue / 60)
  const seconds = safeValue % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

/**
 * 
 * 
 * 
 *
 * @param {number} percent - Głośność w procentach (0-100)
 * @param {'linear'|'sqrt'|'square'} [curve='linear'] - Typ krzywej regulacji
 * @returns {number} - Wartość głośności (0-1)
 */
function toEffectiveVolume(percent, curve = 'linear') {
  const safePercent = Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 0;
  if (safePercent === 0) return 0;
  const normalized = safePercent / 100;
  switch (curve) {
    case 'square': return normalized * normalized;
    case 'sqrt':   return Math.sqrt(normalized);
    // Logarytmiczna krzywa audio: 0%→0, 1%≈-40dB, 50%≈-20dB, 75%≈-10dB, 100%→0dB
    // Naturalna dla ucha — pokrywa pełen zakres dynamiki bez "głośnego" minimum
    case 'log':    return Math.pow(10, 2 * (normalized - 1));
    case 'linear':
    default:       return normalized;
  }
}

function extractYoutubeId(url) {
  try {
    const m = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/)
    return m ? m[1] : null
  } catch { return null }
}

function extractYoutubePlaylistId(url) {
  try {
    const m = url.match(/[?&]list=([a-zA-Z0-9_-]+)/)
    return m ? m[1] : null
  } catch { return null }
}

function renderChatText(text) {
  if (!text) return null
  const parts = text.split(/(https?:\/\/[^\s]+)/g)
  const nodes = []
  let previewAdded = false
  parts.forEach((part, i) => {
    if (/^https?:\/\//.test(part)) {
      const ytId = extractYoutubeId(part)
      nodes.push(
        <a key={i} href={part} className="chat-link" target="_blank" rel="noreferrer">
          {part}
        </a>
      )
      if (ytId && !previewAdded) {
        previewAdded = true
        nodes.push(
          <div key={`yt-${i}`} className="chat-link-preview">
            <img src={`https://img.youtube.com/vi/${ytId}/mqdefault.jpg`} alt="" className="chat-preview-thumb" draggable={false} />
            <span className="chat-preview-label">▶ YouTube</span>
          </div>
        )
      }
    } else if (part) {
      nodes.push(part)
    }
  })
  return nodes
}

function buildFavoriteEntry(type, item, genreId) {
  return {
    key: `${type}:${item.id}`,
    type,
    genreId,
    item,
  }
}

function getStationGradientArt(name) {
  let hash = 0
  for (let i = 0; i < (name || '').length; i++) {
    hash = ((hash << 5) - hash) + name.charCodeAt(i)
    hash |= 0
  }
  const hue = Math.abs(hash) % 360
  const light = `hsl(${hue},55%,58%)`
  const dark  = `hsl(${hue},65%,20%)`

  // Split name into max 2 lines of ~12 chars each
  const label = (name || 'Radio').trim()
  const words = label.split(/\s+/)
  const lines = []
  let cur = ''
  for (const word of words) {
    const chunk = word.slice(0, 13)
    if (!cur) { cur = chunk }
    else if ((cur + ' ' + chunk).length <= 13) { cur += ' ' + chunk }
    else { lines.push(cur); if (lines.length >= 2) break; cur = chunk }
  }
  if (cur && lines.length < 2) lines.push(cur)

  const baseY = lines.length === 1 ? 44 : 37
  const textEls = lines.map((line, i) =>
    `<text x="40" y="${baseY + i * 15}" text-anchor="middle" dominant-baseline="middle" font-family="system-ui,sans-serif" font-size="10.5" font-weight="700" fill="rgba(255,255,255,0.82)" letter-spacing="0.3">${line}</text>`
  ).join('')

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${light}"/><stop offset="100%" stop-color="${dark}"/></linearGradient></defs><rect width="80" height="80" fill="url(#g)"/>${textEls}</svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

function getPlaceholderArt(label, type) {
  if (type === 'radio') return getStationGradientArt(label)
  const safeLabel = encodeURIComponent((label || 'Track').slice(0, 18))
  return `https://placehold.co/320x320/1c1d3c/ffd36e?text=${safeLabel}`
}

function sanitizeImageUrl(url) {
  const safeUrl = sanitizeRuntimeUrl(url)
  if (!safeUrl) return ''
  try {
    const u = new URL(safeUrl)
    const host = u.hostname.toLowerCase()
    const path = u.pathname.toLowerCase()
    // Znane źródła generujące duży szum 404/403/412/429.
    if (host.includes('upload.wikimedia.org')) return ''
    if (host.includes('24dubstep.pl')) return ''
    if (host.includes('firebasestorage.googleapis.com')) return ''
    if (host.includes('super-radio-mobile.devhub.top')) return ''
    if (host.includes('superradio.cc')) return ''
    if (host.includes('radiofrance.fr') && path.includes('favicon')) return ''
    if (host.includes('lesonunique.com') && path.includes('/images_flux/logos/')) return ''
    if (path.endsWith('/apple-touch-icon.png')) return ''
    return safeUrl
  } catch {
    return ''
  }
}

function withFallbackArt(event, label, type) {
  const target = event.currentTarget
  const failed = target.src
  if (failed && !failed.startsWith('https://placehold.co') && !failed.startsWith('data:')) {
    failedImageUrls.add(failed)
  }
  target.onerror = null
  target.src = getPlaceholderArt(label, type)
}

function safeArt(url, label, type) {
  const clean = sanitizeImageUrl(url)
  if (!clean || failedImageUrls.has(clean)) return getPlaceholderArt(label, type)
  return clean
}

function getDiscordTrackArt(track) {
  const primary = sanitizeImageUrl(track?.thumbnail)
  if (primary) return primary
  const ytId = String(track?.id || '').trim() || extractYoutubeId(String(track?.url || '').trim())
  if (ytId) return `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`
  return ''
}

function shuffleArray(arr) {
  const copy = [...arr]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

// Statyczne dane dla idle wave — kształt łuku sinusoidalnego
const IDLE_BARS = Array.from({ length: 48 }, (_, i) => {
  const t = i / 47
  return Math.round(12 + Math.sin(t * Math.PI) * 58 + Math.sin(t * Math.PI * 3) * 10)
})

const CHAT_COMMANDS = [
  { cmd: '/next',   desc: 'Następny utwór/stacja',          argHint: '',                role: 'mod' },
  { cmd: '/stop',   desc: 'Zatrzymaj odtwarzanie',          argHint: '',                role: 'mod' },
  { cmd: '/pause',  desc: 'Pauza',                          argHint: '',                role: 'mod' },
  { cmd: '/play',   desc: 'Wznów odtwarzanie',              argHint: '',                role: 'mod' },
  { cmd: '/mute',   desc: 'Wycisz użytkownika',             argHint: '[nick] [sek=30]', role: 'host' },
  { cmd: '/unmute', desc: 'Odcisz użytkownika',             argHint: '[nick]',          role: 'host' },
  { cmd: '/clear',  desc: 'Wyczyść czat',                   argHint: '',                role: 'host' },
  { cmd: '/me',     desc: 'Akcja/emote',                    argHint: '[tekst]',         role: 'mod' },
  { cmd: '/msg',    desc: 'Prywatna wiadomość',             argHint: '[nick] [tekst]',  role: 'all' },
  { cmd: '/r',      desc: 'Odpowiedz na ostatni PM',        argHint: '[tekst]',         role: 'all' },
  { cmd: '/vol',    desc: 'Ustaw głośność',                 argHint: '[0-100]',         role: 'all' },
  { cmd: '/queue',  desc: 'Pokaż kolejkę',                  argHint: '',                role: 'all' },
  { cmd: '/sys',    desc: 'Wł/Wył wiadomości systemowe',   argHint: '',                role: 'all' },
  { cmd: '/help',   desc: 'Lista komend',                   argHint: '',                role: 'all' },
]

const LibraryItem = memo(function LibraryItem({ item, selected, mode, activeTrackRef, onSelect, onSuggest, isSuggested, canSuggest, art, flag }) {
  return (
    <div
      ref={selected ? activeTrackRef : null}
      className={`library-item${selected ? ' active' : ''}${canSuggest ? ' with-suggest' : ''}`}
      onClick={() => onSelect(item)}
      style={{ cursor: 'pointer' }}
    >
      <div className="item-art with-badge">
        <img
          src={art}
          alt=""
          loading="lazy"
          onError={(e) => withFallbackArt(e, mode === 'radio' ? item.name : item.title, mode === 'radio' ? 'radio' : 'track')}
        />
        <span className="flag-badge small">{flag}</span>
      </div>
      <div className="item-copy">
        <strong>{mode === 'radio' ? item.name : item.title}</strong>
        <span>
          {mode === 'radio'
            ? [item.country, item.codec, item.votes ? `${item.votes} głosów` : ''].filter(Boolean).join(' • ')
            : [item.author, item.duration].filter(Boolean).join(' • ')}
        </span>
      </div>
      {canSuggest && (
        <button
          className={`suggest-btn${isSuggested ? ' done' : ''}`}
          title={isSuggested ? 'Już zasugerowałeś' : 'Zasugeruj hostowi'}
          onClick={(e) => onSuggest(e, item)}
        >{isSuggested ? '✓' : '+'}</button>
      )}
    </div>
  )
})

// ─── TV — HLS player wrapper ─────────────────────────────────────────────────
function TvChannelPlayer({ channel, videoRef, onError, onPlaying, onPause, onStall, volume, expanded = false }) {
  const innerRef = useRef(null)
  const resolvedRef = videoRef || innerRef
  useEffect(() => {
    // Wymuś clip-path na wewnętrznym <video> w Shadow DOM hls-video-element.
    const el = resolvedRef.current
    if (!el) return
    const apply = () => {
      const vid = el.nativeEl
      if (vid) vid.style.clipPath = 'inset(0)'
    }
    apply()
    const t = setTimeout(apply, 150)
    return () => clearTimeout(t)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const el = resolvedRef.current
    if (!el) return
    // Ustaw głośność natychmiast — zanim autoPlay wyda dźwięk
    if (volume !== undefined) el.volume = volume
    const onErr  = () => onError?.()
    const onPlay = () => onPlaying?.()
    const onPaus = () => onPause?.()
    const onWait = () => onStall?.()
    el.addEventListener('error',   onErr)
    el.addEventListener('playing', onPlay)
    el.addEventListener('pause',   onPaus)
    el.addEventListener('stalled', onWait)
    el.addEventListener('waiting', onWait)
    return () => {
      el.removeEventListener('error',   onErr)
      el.removeEventListener('playing', onPlay)
      el.removeEventListener('pause',   onPaus)
      el.removeEventListener('stalled', onWait)
      el.removeEventListener('waiting', onWait)
    }
  }, [onError, onPlaying, onPause, onStall, volume])

  return (
    <HlsVideo
      ref={resolvedRef}
      src={channel.url}
      autoPlay={false}
      style={{ width: '100%', height: '100%', display: 'block', background: '#000', borderRadius: expanded ? 0 : 14 }}
    />
  )
}

// ─── TV — kategorie i parser M3U ─────────────────────────────────────────────
// Kurowane polskie kanały TVP — statyczne HLS (tvpstream API jest nieaktywne)
const CURATED_TV_PL = [
  { id: 'tvp1',       name: 'TVP 1',       logo: '', country: 'PL', url: 'https://ec06-krk3.cache.orange.pl/dai4/org1/vb/104/tvp1hd/index.m3u8' },
  { id: 'tvpinfo',    name: 'TVP Info',    logo: '', country: 'PL', url: 'http://78.130.250.2:8023/play/a03b/index.m3u8' },
  { id: 'tvppolonia', name: 'TVP Polonia', logo: '', country: 'PL', url: 'https://dash2.antik.sk/live/test_tvp_polonia/playlist.m3u8' },
  { id: 'tvpworld',   name: 'TVP World',   logo: '', country: 'PL', url: 'https://dash2.antik.sk/live/test_tvp_world/playlist.m3u8' },
]

const TV_POLAND_TRUSTED_EXTRA_URLS = [
  'https://iptv-org.github.io/iptv/languages/pol.m3u',
  'https://iptv-org.github.io/iptv/regions/europe.m3u',
  'https://iptv-org.github.io/iptv/categories/news.m3u',
  'https://iptv-org.github.io/iptv/categories/music.m3u'
]

const TV_RETRO_LOCAL_PATTERN = /\b(retro|classic|vintage|oldies|local|regional|community|city|travel|weather|shop|music|party|dance|fun|comedy)\b/i

const TV_CATEGORIES = [
  {
    id: 'all',
    label: '🌐 Wszystkie',
    url: 'https://iptv-org.github.io/iptv/index.m3u',
    extraUrls: ['https://raw.githubusercontent.com/Free-TV/IPTV/master/playlist.m3u8']
  },
  {
    id: 'pl',
    label: '🇵🇱 Polskie',
    url: 'https://iptv-org.github.io/iptv/countries/pl.m3u',
    extraUrls: TV_POLAND_TRUSTED_EXTRA_URLS,
    countryHints: ['PL'],
    curated: CURATED_TV_PL
  },
  { id: 'news',          label: '📰 Wiadomości',    url: 'https://iptv-org.github.io/iptv/categories/news.m3u' },
  { id: 'music',         label: '🎵 Muzyczne',      url: 'https://iptv-org.github.io/iptv/categories/music.m3u' },
  {
    id: 'retro-local',
    label: '🪩 Dziwne / Retro / Local',
    url: 'https://iptv-org.github.io/iptv/categories/classic.m3u',
    extraUrls: [
      'https://iptv-org.github.io/iptv/categories/public.m3u',
      'https://iptv-org.github.io/iptv/categories/travel.m3u',
      'https://iptv-org.github.io/iptv/categories/weather.m3u',
      'https://iptv-org.github.io/iptv/categories/shop.m3u',
      'https://iptv-org.github.io/iptv/categories/relax.m3u'
    ],
    keywordFilter: TV_RETRO_LOCAL_PATTERN
  },
  { id: 'sports',        label: '⚽ Sport',          url: 'https://iptv-org.github.io/iptv/categories/sports.m3u' },
  { id: 'entertainment', label: '🎬 Rozrywka',      url: 'https://iptv-org.github.io/iptv/categories/entertainment.m3u' },
  { id: 'kids',          label: '👶 Dla dzieci',    url: 'https://iptv-org.github.io/iptv/categories/kids.m3u' },
  { id: 'science',       label: '🔭 Nauka',         url: 'https://iptv-org.github.io/iptv/categories/science.m3u' },
  { id: 'documentary',   label: '🎥 Dokumentalne',  url: 'https://iptv-org.github.io/iptv/categories/documentary.m3u' },
]

const TV_COMMON_COUNTRY_CODES = [
  'PL', 'US', 'GB', 'DE', 'FR', 'IT', 'ES', 'PT', 'NL', 'BE', 'CH', 'AT', 'SE', 'NO', 'DK', 'FI', 'IE',
  'CZ', 'SK', 'HU', 'RO', 'BG', 'HR', 'SI', 'RS', 'BA', 'ME', 'MK', 'AL', 'GR', 'TR', 'UA', 'LT', 'LV',
  'EE', 'IS', 'LU', 'MD', 'GE', 'AM', 'AZ', 'IL', 'AE', 'SA', 'QA', 'KW', 'EG', 'MA', 'TN', 'DZ', 'ZA',
  'KE', 'NG', 'GH', 'IN', 'PK', 'BD', 'LK', 'NP', 'TH', 'VN', 'MY', 'SG', 'ID', 'PH', 'JP', 'KR', 'TW',
  'HK', 'CN', 'AU', 'NZ', 'CA', 'MX', 'BR', 'AR', 'CL', 'CO', 'PE', 'VE', 'UY', 'PY', 'BO', 'EC', 'CR',
  'PA', 'DO', 'CU', 'JM', 'TT', 'PR', 'AW', 'CW'
]

function normalizeCountryToken(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const TV_COUNTRY_NAME_ALIASES = new Map([
  ['poland', 'PL'],
  ['polska', 'PL'],
  ['pol', 'PL'],
  ['polish', 'PL'],
  ['jezyk polski', 'PL'],
  ['united states', 'US'],
  ['usa', 'US'],
  ['u s a', 'US'],
  ['united kingdom', 'GB'],
  ['great britain', 'GB'],
  ['uk', 'GB'],
  ['england', 'GB'],
  ['germany', 'DE'],
  ['deutschland', 'DE'],
  ['france', 'FR'],
  ['italy', 'IT'],
  ['spain', 'ES'],
  ['portugal', 'PT'],
  ['netherlands', 'NL'],
  ['holland', 'NL'],
  ['czech republic', 'CZ'],
  ['czechia', 'CZ'],
  ['slovakia', 'SK'],
  ['ukraine', 'UA'],
  ['turkey', 'TR'],
  ['turkiye', 'TR'],
  ['south korea', 'KR'],
  ['north korea', 'KP'],
  ['united arab emirates', 'AE'],
  ['uae', 'AE']
])

const TV_REGION_NAME_TO_CODE = (() => {
  const map = new Map(TV_COUNTRY_NAME_ALIASES)
  if (!countryRegionNames) return map
  for (const code of TV_COMMON_COUNTRY_CODES) {
    try {
      const name = countryRegionNames.of(code)
      const normalized = normalizeCountryToken(name)
      if (normalized) map.set(normalized, code)
    } catch {}
  }
  return map
})()

const TV_POLISH_HINT_PATTERN = /\b(polska|poland|polski|polskie|tvp|polsat|tvn|eska|polo\s*tv|republika|trwam|wpolsce24|w\s*polsce\s*24)\b/i

function isLikelyPolishFeed(url) {
  const value = String(url || '').toLowerCase()
  return value.includes('/countries/pl.m3u') || value.includes('/languages/pol.m3u')
}

function isLikelyPolishTvChannel(channel) {
  if (!channel) return false
  const countries = getTvChannelCountryCodes(channel)
  if (countries.includes('PL')) return true

  const lang = normalizeCountryToken(channel.languageRaw || '')
  if (lang.includes('pol') || lang.includes('polish') || lang.includes('polski')) return true

  const text = `${channel.name || ''} ${channel.id || ''}`
  if (TV_POLISH_HINT_PATTERN.test(text)) return true

  try {
    const host = new URL(channel.url).hostname.toLowerCase()
    if (host.endsWith('.pl')) return true
  } catch {}

  if (channel.feedHintCountry === 'PL') return true
  return false
}

function resolveCountryTokenToCode(token) {
  const upper = String(token || '').trim().toUpperCase()
  if (/^[A-Z]{2}$/.test(upper)) return upper
  const normalized = normalizeCountryToken(token)
  if (!normalized) return ''
  return TV_REGION_NAME_TO_CODE.get(normalized) || ''
}

function sanitizeTvLogoUrl(url) {
  if (!url) return ''
  try {
    const u = new URL(url)
    const host = u.hostname.toLowerCase()
    if (host.includes('upload.wikimedia.org')) return ''
    if (host.includes('24dubstep.pl')) return ''
    return url
  } catch {
    return ''
  }
}

function normalizeTvCountryCodes(countryRaw, channelId = '', streamUrl = '') {
  const codes = new Set()
  const rawTokens = String(countryRaw || '')
    .split(/[\s,;|/]+/)
    .map((t) => t.trim())
    .filter(Boolean)

  for (const token of rawTokens) {
    const code = resolveCountryTokenToCode(token)
    if (code) codes.add(code)
  }

  const idMatch = String(channelId || '').toUpperCase().match(/(?:^|[._-])([A-Z]{2})(?:$|[._-])/)
  if (idMatch?.[1]) codes.add(idMatch[1])

  return [...codes]
}

function parseM3U(text) {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean)
  const channels = []
  const MAX_CHANNELS = 12000
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].startsWith('#EXTINF')) continue
    const info = lines[i]
    let j = i + 1
    while (j < lines.length && lines[j].startsWith('#')) j += 1
    const url = lines[j]
    if (!url || url.startsWith('#')) continue
    if (!/^https?:\/\//i.test(url)) continue          // bezpieczeństwo — tylko http/https
    if (/liveovh\d+\.cda\.pl/.test(url)) continue     // CDA CDN wymaga tokenów auth
    const name    = (info.match(/,(.+)$/)         || [])[1]?.trim() || 'Kanał'
    const logoRaw = (info.match(/tvg-logo="([^"]*)"/) || [])[1] || ''
    const logo    = sanitizeTvLogoUrl(logoRaw)
    const id      = (info.match(/tvg-id="([^"]*)"/)     || [])[1] || url
    const countryRaw = (info.match(/tvg-country="([^"]*)"/) || [])[1] || ''
    const groupTitleRaw = (info.match(/group-title="([^"]*)"/) || [])[1] || ''
    const languageRaw = (info.match(/tvg-language="([^"]*)"/) || [])[1] || ''
    const countryCodes = normalizeTvCountryCodes(
      `${countryRaw} ${groupTitleRaw} ${languageRaw}`,
      id,
      url
    )
    const country = countryCodes[0] || ''
    channels.push({ id, name, logo, country, countryCodes, languageRaw, groupTitleRaw, url })
    if (channels.length >= MAX_CHANNELS) break
    i = j
  }
  return channels
}

function dedupeTvChannels(channels) {
  const seen = new Set()
  const result = []
  for (const ch of channels) {
    const urlKey = String(ch?.url || '').trim().toLowerCase()
    const nameKey = String(ch?.name || '').trim().toLowerCase()
    const key = urlKey || `${nameKey}::${String(ch?.id || '')}`
    if (!key || seen.has(key)) continue
    seen.add(key)
    result.push(ch)
  }
  return result
}

function isValidYoutubeUrl(url) {
  try {
    const u = new URL(url)
    return ['youtube.com','www.youtube.com','youtu.be','m.youtube.com'].includes(u.hostname)
  } catch { return false }
}

function getYoutubeVideoId(url) {
  try {
    const u = new URL(url)
    if (u.hostname === 'youtu.be') return u.pathname.slice(1).split(/[?#]/)[0]
    let id = u.searchParams.get('v')
    if (!id) { const m = u.pathname.match(/\/(?:embed|v|shorts|live)\/([\w-]{11})/); if (m) id = m[1] }
    return id || null
  } catch { return null }
}

function getYoutubeEmbedUrl(url) {
  const id = getYoutubeVideoId(url)
  if (!id) return null
  return `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&modestbranding=1&enablejsapi=1&controls=0`
}

function App() {
  const TV_DVR_LIVE_BUFFER = 12
  const TV_DVR_MAX_WINDOW_SECONDS = 180
  const ZOOM_LEVELS = Array.from({ length: 31 }, (_, i) => Math.round((0.70 + i * 0.02) * 100) / 100)
  const ZOOM_LABELS = ZOOM_LEVELS.map(f => `${Math.round(f * 100)}%`)
  const ZOOM_NAMES  = ZOOM_LEVELS.map((f, i) => {
    const pct = Math.round(f * 100)
    const w   = Math.round(1460 * f)
    const h   = Math.round(940  * f)
    return i === 16 ? `102% — Normalne (${w} × ${h})` : `${pct}% — ${w} × ${h}`
  })
  const [zoomIdx, setZoomIdx] = useState(16)
  const [pendingZoom, setPendingZoom] = useState(null) // wybrany ale nie zapisany
  const [showSizePanel, setShowSizePanel] = useState(false)

  const [appVersion, setAppVersion] = useState('')
  const [versionHistory, setVersionHistory] = useState([])
  const [versionPopupOpen, setVersionPopupOpen] = useState(false)
  const [radioGardenMode, setRadioGardenMode] = useState(false)
  const [rgResults, setRgResults] = useState([])
  const [rgLoading, setRgLoading] = useState(false)
  const [rgCountry, setRgCountry] = useState('')
  const [rgLoadingId] = useState(null)
  const rgDebounceRef = useRef(null)
  const [updateInfo, setUpdateInfo] = useState(null) // null | { hasUpdate, newVersion, changelog }

  useEffect(() => {
    window.playerBridge?.getVersion?.().then(v => {
      if (v?.version) { setAppVersion(v.version); setVersionHistory(v.history || []) }
    })
    // Dźwięk startowy po chwili (żeby AudioContext mógł się zainicjować)
    const startSound = setTimeout(() => soundStartup(), 800)
    // Sprawdź aktualizacje 3s po starcie (nie blokuj ładowania UI)
    const t = setTimeout(() => {
      window.playerBridge?.checkUpdate?.().then(info => {
        if (info?.hasUpdate) setUpdateInfo(info)
      }).catch(() => {})
    }, 3000)
    return () => { clearTimeout(t); clearTimeout(startSound) }
  }, [])

  const [splashVisible, setSplashVisible] = useState(true)
  const [splashFading, setSplashFading] = useState(false)

  useEffect(() => {
    const t1 = setTimeout(() => setSplashFading(true), 1800)
    const t2 = setTimeout(() => setSplashVisible(false), 2600)
    return () => { clearTimeout(t1); clearTimeout(t2) }
  }, [])

  // Przywracanie trybu i podgatunku playera z localStorage
  const [mode, setMode] = useState(() => localStorage.getItem('hiphop-player-mode') || 'radio')
  // Przywracanie wybranego gatunku i widoku biblioteki z localStorage
  const [genreId, setGenreId] = useState(() => localStorage.getItem('hiphop-player-genre') || genres[0].id)
  const [libraryView, setLibraryView] = useState(() => localStorage.getItem('hiphop-player-libraryview') || 'all')
  const [ytLoggedIn, setYtLoggedIn] = useState(false)
  const [myPlaylists, setMyPlaylists] = useState([])
  const [myPlaylistsLoading, setMyPlaylistsLoading] = useState(false)
  const [loadingPlaylistId, setLoadingPlaylistId] = useState(null)
  const [chatInput, setChatInput] = useState('')
  const [chatUnread, setChatUnread] = useState(0)
  const chatEndRef = useRef(null)
  const [cmdSuggestions, setCmdSuggestions] = useState([])
  const [cmdSuggestIdx, setCmdSuggestIdx] = useState(0)
  const cmdListRef = useRef(null)
  const lastPmSenderRef = useRef(null)
    // Zapisuj wybrany gatunek do localStorage przy każdej zmianie
    useEffect(() => {
      localStorage.setItem('hiphop-player-genre', genreId)
    }, [genreId])

    // Zapisuj widok biblioteki do localStorage przy każdej zmianie
    useEffect(() => {
      localStorage.setItem('hiphop-player-libraryview', libraryView)
    }, [libraryView])

  // Przywracanie filtra kraju i frazy wyszukiwania stacji z localStorage
  const [countryFilter, setCountryFilter] = useState('PL')
  const [radioTagFilter, setRadioTagFilter] = useState('hiphop')
  const [stationSearchTerm, setStationSearchTerm] = useState(() => localStorage.getItem('hiphop-player-stationsearch') || '')
  const [visibleStationCount, setVisibleStationCount] = useState(40)
  const stationListSentinelRef = useRef(null)
  const libraryListRef = useRef(null)
  const [filters, setFilters] = useState(loadSavedFilters)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [curatedTracksKey, setCuratedTracksKey] = useState(0)
  const filtersRef = useRef(filters)
  useEffect(() => { filtersRef.current = filters }, [filters])
  const [stations, setStations] = useState([])
  const [countryBoostStations, setCountryBoostStations] = useState([])
  const [radioLoading, setRadioLoading] = useState(false)
  const [radioError, setRadioError] = useState('')
  const [currentStation, setCurrentStation] = useState(null)
  const [stationStreams, setStationStreams] = useState([])
  const [stationStreamIndex, setStationStreamIndex] = useState(0)
  const [primaryStationStreamCount, setPrimaryStationStreamCount] = useState(0)
  const [isSwitchingStationStream, setIsSwitchingStationStream] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [searchResults, setSearchResults] = useState([])
  const [curatedTracks, setCuratedTracks] = useState([])
  const [trackLoading, setTrackLoading] = useState(false)
  const [trackPage, setTrackPage] = useState(0)
  const PAGE_SIZE = 50
  const [trackError, setTrackError] = useState('')
  const [currentTrack, setCurrentTrack] = useState(null)
  const [isRadioPlaying, setIsRadioPlaying] = useState(false)
  const [isRadioBuffering, setIsRadioBuffering] = useState(false)
  const [isTrackPlaying, setIsTrackPlaying] = useState(false)
  const [isTrackReady, setIsTrackReady] = useState(false)
  const [devPanelOpen, setDevPanelOpen] = useState(false)

  const [sessionEndedMsg, setSessionEndedMsg] = useState(null)
  const [radioNowPlaying, setRadioNowPlaying] = useState('')
  const [radioNowPlayingAt, setRadioNowPlayingAt] = useState(null)
  const [radioPlayHistory, setRadioPlayHistory] = useState([])
  const prevRadioNowPlayingRef = useRef('')
  const radioNowPlayingRef     = useRef('')
  const [trackDuration, setTrackDuration] = useState(0)
  const [trackTime, setTrackTime] = useState(0)
  const [discordTrackSyncNonce, setDiscordTrackSyncNonce] = useState(0)
  const [trackStreamUrl, setTrackStreamUrl] = useState('')
  const trackTimeRef = useRef(0)
  const pendingRemoteSeekRef = useRef(null)
  const [isSeeking, setIsSeeking] = useState(false)
  const isSeekingRef = useRef(false)
  const [sessionModalOpen, setSessionModalOpen] = useState(false)
  const [tvCastOpen, setTvCastOpen] = useState(false)
  const [tvActiveDevice, setTvActiveDevice] = useState(null)
  const tvActiveDeviceRef = useRef(null)
  const tvLastCastKeyRef  = useRef('')
  const [joinCodeInput, setJoinCodeInput] = useState('')
  const [myNickname, setMyNickname] = useState(() => localStorage.getItem('together-nickname') || '')
  const [sessionToast, setSessionToast] = useState('')
  const sessionToastTimerRef = useRef(null)
  const [codeCopied, setCodeCopied] = useState(false)
  const codeCopiedTimerRef = useRef(null)
  const [suggestedIds, setSuggestedIds] = useState(new Set())
  const [similarItems, setSimilarItems] = useState([])
  const [similarLoading, setSimilarLoading] = useState(false)
  const [refreshSimilarTrigger, setRefreshSimilarTrigger] = useState(0)
  const lastSimilarQueueLengthRef = useRef(0)
  const [gameLobbyOpen, setGameLobbyOpen] = useState(false)
  const [gameState, setGameState] = useState('waiting') // 'waiting' | 'playing'
  const [lyricsVisible, setLyricsVisible] = useState(false)
  const [lyricsOffset,  setLyricsOffset]  = useState(0)
  const [monopolyOpen, setMonopolyOpen] = useState(false)
  const [monopolyPlayers, setMonopolyPlayers] = useState([])
  const [monopolyDuration, setMonopolyDuration] = useState(7200)
  const monopolyAutoOpenedRef = useRef(false)

  // Refs do bezpośrednich aktualizacji DOM podczas przeciągania (bez re-renderu)
  const volumeFillRef = useRef(null)
  const volumeThumbRef = useRef(null)
  const volumeLabelRef = useRef(null)
  const pendingVolumeRef = useRef(null)
  const lastVolumeBeforeMuteRef = useRef(35)
  const seekFillRef = useRef(null)
  const seekThumbRef = useRef(null)
  const seekTimeDisplayRef = useRef(null)
  const seekBufferRef = useRef(null)
  const seekValueRef = useRef(null)
  const playerRef = useRef(null)

  const [loadingMoreTracks, setLoadingMoreTracks] = useState(false)
  const [previousTracks, setPreviousTracks] = useState([])
  const [trackHistory, setTrackHistory] = useState(loadHistory)
  const [historyExpanded, setHistoryExpanded] = useState(false)

  useEffect(() => {
    function onKeyDown(e) {
      if (e.key !== 'F9') return
      e.preventDefault()
      setDevPanelOpen((v) => !v)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  // ─── TV ───────────────────────────────────────────────────────────────────
  const [tvSubMode, setTvSubMode]         = useState('channels') // 'channels' | 'youtube'
  const [tvCategoryId, setTvCategoryId]   = useState('pl')
  const [tvChannels, setTvChannels]       = useState([])
  const [tvLoading, setTvLoading]         = useState(false)
  const [currentTvChannel, setCurrentTvChannel] = useState(null)
  const [tvPlayerError, setTvPlayerError] = useState(false)
  const [tvYoutubeInput, setTvYoutubeInput] = useState('')
  const [tvYoutubeUrl, setTvYoutubeUrl]   = useState('')
  const [tvChannelSearch, setTvChannelSearch] = useState('')
  const [tvChannelPage, setTvChannelPage]     = useState(0)
  const [tvCountryFilter, setTvCountryFilter] = useState('')
  const [tvCountryPickerOpen, setTvCountryPickerOpen] = useState(false)
  const [tvCountrySearch, setTvCountrySearch] = useState('')
  const [tvExpandMode, setTvExpandMode] = useState('normal') // 'normal' | 'app' | 'monitor'
  const [tvStreamNonce, setTvStreamNonce] = useState(0)
  const TV_PAGE_SIZE = 40
  const tvPlayerRef    = useRef(null)
  const tvVideoRef     = useRef(null)
  const tvPlayerWrapRef = useRef(null)
  const tvCountryPickerRef = useRef(null)
  const [tvIsPlaying, setTvIsPlaying] = useState(false)
  const [tvCurrentTime, setTvCurrentTime]       = useState(0)
  const [tvSeekableStart, setTvSeekableStart]   = useState(0)
  const [tvSeekableEnd, setTvSeekableEnd]       = useState(0)
  const [tvHasDvr, setTvHasDvr]               = useState(false)
  const tvLastProgressRef = useRef({ time: 0, at: 0 })
  const tvRecoverTimerRef = useRef(null)
  const tvM3uAbortRef = useRef(null)
  const tvAutoRetryRef = useRef(0)
  const onTvError   = useCallback(() => setTvPlayerError(true),  [])
  const onTvPlaying = useCallback(() => { setTvPlayerError(false); setTvIsPlaying(true) }, [])
  const onTvPause   = useCallback(() => setTvIsPlaying(false), [])

  useEffect(() => {
    if (!tvCountryPickerOpen) return
    const onDocClick = (event) => {
      if (!tvCountryPickerRef.current?.contains(event.target)) {
        setTvCountryPickerOpen(false)
        setTvCountrySearch('')
      }
    }
    const onEsc = (event) => {
      if (event.key === 'Escape') {
        setTvCountryPickerOpen(false)
        setTvCountrySearch('')
      }
    }
    document.addEventListener('mousedown', onDocClick)
    window.addEventListener('keydown', onEsc)
    return () => {
      document.removeEventListener('mousedown', onDocClick)
      window.removeEventListener('keydown', onEsc)
    }
  }, [tvCountryPickerOpen])

  const recoverTvStream = useCallback(() => {
    if (mode !== 'tv' || !currentTvChannel || tvSubMode !== 'channels') return
    // Krótki debounce, żeby nie robić wielu restartów naraz.
    if (tvRecoverTimerRef.current) return
    tvRecoverTimerRef.current = setTimeout(() => {
      tvRecoverTimerRef.current = null
      const el = tvVideoRef.current
      try {
        if (el) {
          const base = Number.isFinite(el.seekable?.length) && el.seekable.length > 0 ? el.seekable.end(0) : null
          el.load?.()
          el.play?.().catch(() => {})
          if (base !== null) el.currentTime = Math.max(el.seekable.start(0), base - 10)
        } else {
          setTvStreamNonce(n => n + 1)
        }
      } catch {
        setTvStreamNonce(n => n + 1)
      }
      tvAutoRetryRef.current += 1
      if (tvAutoRetryRef.current > 3) {
        setTvPlayerError(true)
      }
    }, 900)
  }, [mode, currentTvChannel, tvSubMode])

  const onTvStall = useCallback(() => {
    if (!tvIsPlaying || !currentTvChannel) return
    recoverTvStream()
  }, [tvIsPlaying, currentTvChannel, recoverTvStream])

  useEffect(() => {
    if (!tvPlayerError || tvSubMode !== 'channels' || !currentTvChannel) return
    recoverTvStream()
  }, [tvPlayerError, tvSubMode, currentTvChannel, recoverTvStream])

  // ─── TV YouTube IFrame API ─────────────────────────────────────────────────
  const tvYtIframeRef    = useRef(null)
  const tvYtVolRef       = useRef(35)
  const [tvYtPlaying, setTvYtPlaying]         = useState(false)
  const [tvYtCurrentTime, setTvYtCurrentTime] = useState(0)
  const [tvYtDuration, setTvYtDuration]       = useState(0)
  const [tvYtTitle, setTvYtTitle]             = useState('')
  const [tvYtThumbnail, setTvYtThumbnail]     = useState('')
  const [tvYtCc, setTvYtCc]                  = useState(false)

  // Wyjście z trybu rozszerzonego — Escape
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        window.playerBridge?.setWindowFullscreen?.(false)
        setTvExpandMode('normal')
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])
  const [suggestions, setSuggestions] = useState([])
  const [showSuggestions, setShowSuggestions] = useState(false)
  const [localQueue, setLocalQueue] = useState([])
  const localQueueRef = useRef([])
  const activeTrackRef = useRef(null)
  const preloadedForRef = useRef(null)
  const [activeTrackQuery, setActiveTrackQuery] = useState('')
  // Inicjalizacja volumePercent z localStorage lub domyślnie 35
  const [volumePercent, setVolumePercent] = useState(() => {
    const stored = localStorage.getItem('hiphop-player-volume')
    const parsed = Number(stored)
    return Number.isFinite(parsed) ? Math.min(100, Math.max(0, parsed)) : 35
  })
  // Inicjalizacja currentStation z localStorage jeśli istnieje
  const [favorites, setFavorites] = useState(loadStoredFavorites)
  // ─── Adaptacyjne FPS: 45 aktywna, 24 nieaktywna, 6 ukryta ──────────────────
  const fpsRef = useRef(45)
  useEffect(() => {
    const update = () => {
      if (document.visibilityState === 'hidden') {
        fpsRef.current = 6
        document.documentElement.classList.add('page-hidden')
      } else {
        fpsRef.current = document.hasFocus() ? 45 : 24
        document.documentElement.classList.remove('page-hidden')
      }
    }
    const onFocus = () => { if (document.visibilityState !== 'hidden') { fpsRef.current = 45; document.documentElement.classList.remove('page-hidden') } }
    const onBlur  = () => { if (document.visibilityState !== 'hidden') fpsRef.current = 24 }
    document.addEventListener('visibilitychange', update)
    window.addEventListener('focus', onFocus)
    window.addEventListener('blur',  onBlur)
    update()
    return () => {
      document.removeEventListener('visibilitychange', update)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('blur',  onBlur)
    }
  }, [])

  // ─── Zegar — bezpośrednia aktualizacja DOM (bez re-renderu całej apki) ──────
  const clockHmRef   = useRef(null)
  const clockSRef    = useRef(null)
  const clockDateRef = useRef(null)
  useEffect(() => {
    const update = () => {
      const now = new Date()
      if (clockHmRef.current)   clockHmRef.current.textContent   = now.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })
      if (clockSRef.current)    clockSRef.current.textContent    = ':' + now.getSeconds().toString().padStart(2, '0')
      if (clockDateRef.current) clockDateRef.current.textContent = now.toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' })
    }
    update()
    const t = setInterval(update, 1000)
    return () => clearInterval(t)
  }, [])

  const [weather, setWeather] = useState(null)
  useEffect(() => {
    const LAT = 52.2297, LON = 21.0122 // Warszawa
    async function fetchWeather() {
      try {
        const res = await fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}` +
          `&current=temperature_2m,weather_code` +
          `&daily=weather_code,temperature_2m_max,temperature_2m_min` +
          `&timezone=Europe%2FWarsaw&forecast_days=5`
        )
        const data = await res.json()
        setWeather({
          temp: Math.round(data.current.temperature_2m),
          code: data.current.weather_code,
          forecast: data.daily.time.slice(1, 5).map((date, i) => ({
            date,
            code: data.daily.weather_code[i + 1],
            max: Math.round(data.daily.temperature_2m_max[i + 1]),
            min: Math.round(data.daily.temperature_2m_min[i + 1]),
          })),
        })
      } catch {}
    }
    fetchWeather()
    const t = setInterval(fetchWeather, 10 * 60 * 1000)
    return () => clearInterval(t)
  }, [])

  const [onlineCount, setOnlineCount] = useState(0)
  useEffect(() => {
    const connectedRef = ref(db, '.info/connected')
    let myPresenceRef = null
    const unsubConnected = onValue(connectedRef, (snap) => {
      if (snap.val() === true) {
        myPresenceRef = push(ref(db, 'presence'))
        onDisconnect(myPresenceRef).remove()
        set(myPresenceRef, { ts: serverTimestamp() })
      }
    })
    const unsubCount = onValue(ref(db, 'presence'), (snap) => {
      const val = snap.val()
      setOnlineCount(val ? Object.keys(val).length : 0)
    })
    return () => {
      unsubConnected()
      unsubCount()
      if (myPresenceRef) remove(myPresenceRef)
    }
  }, [])

  // Przywracanie ostatniej stacji po starcie aplikacji

  useEffect(() => {
    const storedStation = localStorage.getItem('hiphop-player-last-station')
    if (storedStation) {
      try {
        const parsed = JSON.parse(storedStation)
        if (parsed && parsed.id) {
          setCurrentStation(parsed)
          // Ustaw od razu streamy i indeks, jeśli stacje są już załadowane
          setTimeout(() => {
            setStations((prevStations) => {
              const plan = buildStationPlaybackCandidates(parsed, prevStations)
              setStationStreams(plan.entries)
              setStationStreamIndex(0)
              setPrimaryStationStreamCount(plan.primaryCount)

              return prevStations
            })
          }, 0)
        }
      } catch {}
    }
  }, [])


  const audioRef = useRef(null)

  const radioAudioContextRef = useRef(null)
  const radioAnalyserRef = useRef(null)
  const radioSourceNodeRef = useRef(null)
  const radioGainNodeRef = useRef(null)
  const radioCompressorRef = useRef(null)

  const effectiveVolumeRef = useRef(0)
  const loopbackStreamRef = useRef(null)
  const audioMotionRef = useRef(null)
  const audioMotionContainerRef = useRef(null)
  const audioMotionSourceRef = useRef(null)
  const radioVizStreamDestRef = useRef(null)
  const radioStallTimeoutRef = useRef(null)
  const sessionReconnectTimerRef = useRef(null)
  const sessionReconnectCountRef = useRef(0)
  const electricEnergyRef = useRef(0)
  const vizBgCanvasRef = useRef(null)
  const bgCanvasRef = useRef(null)

  // Inicjalizacja AudioMotionAnalyzer — jeden raz przy mount
  useEffect(() => {
    if (!audioMotionContainerRef.current) return

    const audioMotion = new AudioMotionAnalyzer(audioMotionContainerRef.current, {
      mode: 1,                // oddzielne słupki
      channelLayout: 'single',
      frequencyScale: 'log',
      barSpace: 0.1,
      fftSize: 8192,
      smoothing: 0.75,
      showPeaks: false,
      showScaleX: false,
      showScaleY: false,
      overlay: true,
      bgAlpha: 0,
      connectSpeakers: false,
      maxFreq: 16000,
    })

    audioMotion.registerGradient('app', {
      colorStops: [
        { color: '#ff6b2b', pos: 0 },
        { color: '#ffac50', pos: 0.5 },
        { color: '#352c28', pos: 1 },
      ],
    })
    audioMotion.gradient = 'app'

    audioMotion.onCanvasDraw = instance => {
      const bass = instance.getEnergy('bass')
      const overall = instance.getEnergy()
      // Bass daje kopnięcia (kick, sub) — ważniejszy dla chaosu i dynamiki
      electricEnergyRef.current = Math.min(1, bass * 0.6 + overall * 0.4)
    }

    audioMotionRef.current = audioMotion

    return () => {
      audioMotion.destroy()
      audioMotionRef.current = null
    }
  }, [])

  // ─── Tło wizualizera — aurora blobs reagujące na energię ────────────────────
  useEffect(() => {
    if (mode === 'tv') return
    const canvas = vizBgCanvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')

    const blobs = [
      { x: 0.18, y: 0.75, vx: 0.00028, vy: -0.00019, r: [255, 107, 43] },
      { x: 0.80, y: 0.28, vx: -0.00021, vy: 0.00031, r: [255, 58, 90] },
      { x: 0.52, y: 0.55, vx: 0.00014, vy: 0.00022, r: [255, 176, 72] },
    ]

    let smooth = 0
    let raf
    let lastFrame = 0

    const draw = (ts = 0) => {
      const interval = 1000 / fpsRef.current
      if (ts - lastFrame < interval) { raf = requestAnimationFrame(draw); return }
      lastFrame = ts

      const w = canvas.offsetWidth
      const h = canvas.offsetHeight
      ctx.clearRect(0, 0, w, h)

      const raw = electricEnergyRef.current || 0
      smooth += (raw - smooth) * 0.06

      blobs.forEach((b) => {
        b.x += b.vx
        b.y += b.vy
        if (b.x < -0.1 || b.x > 1.1) b.vx *= -1
        if (b.y < -0.1 || b.y > 1.1) b.vy *= -1

        const baseR = Math.min(w, h) * 0.52
        const radius = baseR * (1 + smooth * 1.1)
        const alpha = 0.09 + smooth * 0.18

        const g = ctx.createRadialGradient(b.x * w, b.y * h, 0, b.x * w, b.y * h, radius)
        g.addColorStop(0, `rgba(${b.r[0]},${b.r[1]},${b.r[2]},${alpha.toFixed(3)})`)
        g.addColorStop(0.5, `rgba(${b.r[0]},${b.r[1]},${b.r[2]},${(alpha * 0.3).toFixed(3)})`)
        g.addColorStop(1, `rgba(${b.r[0]},${b.r[1]},${b.r[2]},0)`)

        ctx.fillStyle = g
        ctx.fillRect(0, 0, w, h)
      })

      raf = requestAnimationFrame(draw)
    }

    const resize = () => {
      const dpr = Math.min(devicePixelRatio, 2)
      canvas.width  = Math.round(canvas.offsetWidth  * dpr)
      canvas.height = Math.round(canvas.offsetHeight * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    resize()
    raf = requestAnimationFrame(draw)

    const ro = new ResizeObserver(resize)
    ro.observe(canvas)
    window.addEventListener('resize', resize)

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      window.removeEventListener('resize', resize)
    }
  }, [mode]) // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Tło aplikacji — orby reagujące na energię muzyki ───────────────────────
  useEffect(() => {
    if (mode === 'tv') return
    const canvas = bgCanvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')

    // 16 małych orbów rozsianych po całym ekranie
    // hue: odcień startowy (°), hs: prędkość dryftu odcienia, sz: rozmiar bazowy
    const blobs = [
      // — ciepłe pomarańcze (oryginalne) —
      { x: 0.10, y: 0.08, vx:  0.00030, vy:  0.00020, hue: 20,  hs:  0.008, sz: 0.22 },
      { x: 0.50, y: 0.05, vx: -0.00025, vy:  0.00015, hue: 35,  hs: -0.006, sz: 0.17 },
      { x: 0.90, y: 0.12, vx: -0.00028, vy:  0.00022, hue: 25,  hs:  0.010, sz: 0.19 },
      { x: 0.20, y: 0.30, vx:  0.00022, vy: -0.00018, hue: 15,  hs: -0.007, sz: 0.24 },
      { x: 0.65, y: 0.28, vx: -0.00020, vy:  0.00025, hue: 30,  hs:  0.009, sz: 0.18 },
      { x: 0.85, y: 0.40, vx:  0.00018, vy: -0.00015, hue: 22,  hs: -0.008, sz: 0.20 },
      { x: 0.05, y: 0.52, vx:  0.00026, vy:  0.00012, hue: 28,  hs:  0.007, sz: 0.21 },
      { x: 0.38, y: 0.50, vx: -0.00015, vy: -0.00020, hue: 18,  hs: -0.009, sz: 0.26 },
      { x: 0.72, y: 0.55, vx:  0.00020, vy:  0.00018, hue: 32,  hs:  0.006, sz: 0.19 },
      { x: 0.95, y: 0.62, vx: -0.00024, vy: -0.00016, hue: 14,  hs: -0.007, sz: 0.16 },
      { x: 0.15, y: 0.72, vx:  0.00019, vy: -0.00022, hue: 26,  hs:  0.010, sz: 0.21 },
      { x: 0.48, y: 0.78, vx: -0.00022, vy:  0.00017, hue: 20,  hs: -0.008, sz: 0.23 },
      { x: 0.78, y: 0.75, vx:  0.00025, vy: -0.00019, hue: 33,  hs:  0.008, sz: 0.18 },
      { x: 0.30, y: 0.92, vx:  0.00021, vy: -0.00024, hue: 17,  hs: -0.006, sz: 0.20 },
      { x: 0.62, y: 0.95, vx: -0.00018, vy: -0.00020, hue: 24,  hs:  0.009, sz: 0.17 },
      { x: 0.92, y: 0.88, vx: -0.00020, vy: -0.00015, hue: 28,  hs: -0.007, sz: 0.19 },
      // — dodatkowe kolory rozsiane po kole barw —
      { x: 0.35, y: 0.15, vx:  0.00017, vy:  0.00023, hue: 80,  hs:  0.008, sz: 0.18 }, // żółto-zielony
      { x: 0.74, y: 0.08, vx: -0.00022, vy:  0.00018, hue: 140, hs: -0.007, sz: 0.20 }, // soczysty zielony
      { x: 0.08, y: 0.35, vx:  0.00025, vy:  0.00014, hue: 170, hs:  0.009, sz: 0.17 }, // mięta / teal
      { x: 0.55, y: 0.38, vx: -0.00019, vy: -0.00021, hue: 195, hs: -0.008, sz: 0.21 }, // cyjan
      { x: 0.83, y: 0.22, vx:  0.00021, vy:  0.00016, hue: 220, hs:  0.006, sz: 0.19 }, // niebieski
      { x: 0.25, y: 0.60, vx: -0.00016, vy:  0.00024, hue: 245, hs: -0.009, sz: 0.22 }, // indygo
      { x: 0.58, y: 0.68, vx:  0.00023, vy: -0.00017, hue: 270, hs:  0.010, sz: 0.18 }, // fiolet
      { x: 0.42, y: 0.88, vx: -0.00020, vy: -0.00022, hue: 300, hs: -0.007, sz: 0.20 }, // magenta
      { x: 0.70, y: 0.85, vx:  0.00018, vy:  0.00019, hue: 325, hs:  0.008, sz: 0.17 }, // różowy
      { x: 0.12, y: 0.90, vx:  0.00024, vy: -0.00013, hue: 350, hs: -0.006, sz: 0.19 }, // malinowy / czerwony
    ]

    let smooth = 0
    let beat = 0
    let raf
    let lastFrame = 0

    const draw = (ts = 0) => {
      const interval = 1000 / fpsRef.current
      if (ts - lastFrame < interval) { raf = requestAnimationFrame(draw); return }
      lastFrame = ts

      const w = canvas.offsetWidth
      const h = canvas.offsetHeight
      ctx.clearRect(0, 0, w, h)

      const raw = electricEnergyRef.current || 0
      smooth += (raw - smooth) * (raw > smooth ? 0.10 : 0.04)
      beat   += (raw - beat)   * (raw > beat   ? 0.45 : 0.07)

      document.documentElement.style.setProperty('--card-alpha',    (0.76 - smooth * 0.42).toFixed(3))
      document.documentElement.style.setProperty('--card-blur',     `${(22 + smooth * 20).toFixed(1)}px`)
      document.documentElement.style.setProperty('--item-bg-alpha', (1.0  - smooth * 0.58).toFixed(3))

      ctx.globalCompositeOperation = 'screen'

      blobs.forEach((b) => {
        const speedMul = 1 + smooth * 3.5
        b.x += b.vx * speedMul; b.y += b.vy * speedMul
        if (b.x < -0.12 || b.x > 1.12) b.vx *= -1
        if (b.y < -0.12 || b.y > 1.12) b.vy *= -1

        b.hue = ((b.hue + b.hs + 360) % 360)
        const hue    = ((b.hue - smooth * 90 + 360) % 360)
        const radius = Math.min(w, h) * (b.sz + smooth * 0.18 + beat * 0.14)
        const alpha  = 0.06 + smooth * 0.38 + beat * 0.28

        const g = ctx.createRadialGradient(b.x * w, b.y * h, 0, b.x * w, b.y * h, radius)
        g.addColorStop(0,    `hsla(${hue},92%,62%,${Math.min(alpha, 0.95).toFixed(3)})`)
        g.addColorStop(0.40, `hsla(${hue},85%,52%,${(alpha * 0.22).toFixed(3)})`)
        g.addColorStop(1,    `hsla(${hue},80%,40%,0)`)
        ctx.fillStyle = g
        ctx.fillRect(0, 0, w, h)
      })

      ctx.globalCompositeOperation = 'source-over'
      raf = requestAnimationFrame(draw)
    }

    const resize = () => {
      const dpr = Math.min(devicePixelRatio, 2)
      canvas.width  = Math.round(canvas.offsetWidth  * dpr)
      canvas.height = Math.round(canvas.offsetHeight * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    resize()
    raf = requestAnimationFrame(draw)
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)
    window.addEventListener('resize', resize)
    return () => { cancelAnimationFrame(raf); ro.disconnect(); window.removeEventListener('resize', resize) }
  }, [mode]) // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Thumbar — ref zawsze aktualny, listenerzy rejestrują się raz ─────────
  const thumbarActionsRef = useRef({})
  useEffect(() => {
    thumbarActionsRef.current = {
      prev: () => mode === 'radio' ? handleStationPrev() : handleTrackPrevious(isTrackPlaying),
      next: () => mode === 'radio' ? handleStationNext() : handleTrackNext(true),
      togglePlay: () => handlePlayPause(),
    }
  })
  useEffect(() => {
    if (!window.playerBridge) return
    window.playerBridge.onThumbarPrev(() => thumbarActionsRef.current.prev?.())
    window.playerBridge.onThumbarNext(() => thumbarActionsRef.current.next?.())
    window.playerBridge.onThumbarTogglePlay(() => thumbarActionsRef.current.togglePlay?.())
    // TV Cast — sync status from Chromecast back to app
    window.playerBridge.onCastStatus?.((data) => {
      if (!tvActiveDeviceRef.current) return
      const { playerState, currentTime } = data
      if (playerState === 'PAUSED') {
        setIsTrackPlaying(false)
      } else if (playerState === 'PLAYING') {
        setIsTrackPlaying(true)
      }
      if (typeof currentTime === 'number' && currentTime > 0) {
        setTrackTime(currentTime)
        if (playerRef.current) playerRef.current.currentTime = currentTime
      }
    })
    // TV Cast — skip triggered from TV remote/UI
    window.playerBridge.onCastQueueSkip?.((data) => {
      if (!tvActiveDeviceRef.current) return
      if (data.direction === 'next') handleTrackNext(true)
      else handleTrackPrevious(true)
    })
    // Tryb tła — wyłącz ciężkie animacje CSS gdy okno nie jest aktywne
    window.playerBridge.onAppBackground?.((isBackground) => {
      document.documentElement.classList.toggle('app-background', isBackground)
      if (isBackground) { fpsRef.current = 6 } else if (document.visibilityState !== 'hidden') { fpsRef.current = document.hasFocus() ? 45 : 24 }
    })
  }, [])

  // ─── Zoom — sync z main + blokada Ctrl+/-/0 ─────────────────────────────
  useEffect(() => {
    window.playerBridge?.onZoomIdx?.((idx) => {
      setZoomIdx(idx)
      setPendingZoom(null)
    })
    function blockZoomKeys(e) {
      if (!e.ctrlKey) return
      if (['Equal','Minus','Digit0','NumpadAdd','NumpadSubtract','Numpad0'].includes(e.code) ||
          ['+','-','0','='].includes(e.key)) {
        e.preventDefault()
        e.stopPropagation()
      }
    }
    window.addEventListener('keydown', blockZoomKeys, { capture: true })
    return () => window.removeEventListener('keydown', blockZoomKeys, { capture: true })
  }, [])

  useEffect(() => {
    async function checkYt() {
      const loggedIn = await window.playerBridge?.youtubeCheckLogin?.()
      setYtLoggedIn(!!loggedIn)
    }
    checkYt()
  }, [])

  // ─── Thumbar — aktualizuj ikonę play/pause ────────────────────────────────
  useEffect(() => {
    window.playerBridge?.setThumbarPlaying(
      mode === 'radio' ? isRadioPlaying : isTrackPlaying
    )
  }, [isTrackPlaying, isRadioPlaying, mode])

  // ─── Discord Rich Presence ────────────────────────────────────────────────
  useEffect(() => {
    if (!window.playerBridge) return
    const timer = setTimeout(() => {
      if (mode === 'player') {
        if (!isTrackPlaying || !currentTrack) {
          window.playerBridge.clearDiscordPresence()
          return
        }
        const elapsedMs = Math.max(0, Math.floor(Number(trackTimeRef.current || trackTime || 0))) * 1000
        const durationSeconds = Math.max(0, Math.floor(Number(trackDuration || currentTrack.seconds || 0)))
        const startTimestamp = Date.now() - elapsedMs
        const endTimestamp = durationSeconds > 0
          ? startTimestamp + (durationSeconds * 1000)
          : undefined
        const discordTrackArt = getDiscordTrackArt(currentTrack) || 'appicon'
        window.playerBridge.updateDiscordPresence({
          type: 2,
          name: currentTrack.title || 'Nieznany utwór',
          details: currentTrack.author || 'YouTube',
          state: 'Music App',
          largeImageKey: discordTrackArt,
          largeImageText: currentTrack.title || 'Music App',
          smallImageKey: 'appicon',
          smallImageText: 'byPerru',
          startTimestamp,
          endTimestamp,
        })
        return
      }

      if (mode === 'radio') {
        if (!isRadioPlaying || !currentStation) {
          window.playerBridge.clearDiscordPresence()
          return
        }
        window.playerBridge.updateDiscordPresence({
          type: 2,
          name: radioNowPlaying
            ? `${currentStation.name || 'Radio'} | ${radioNowPlaying}`
            : (currentStation.name || 'Radio'),
          details: radioNowPlaying || 'Kanał na żywo',
          state: 'Music App',
          largeImageKey: sanitizeImageUrl(currentStation.favicon) || 'appicon',
          largeImageText: currentStation.name || 'Radio',
          smallImageKey: 'appicon',
          smallImageText: currentStation.name || 'Radio',
          startTimestamp: Date.now(),
        })
        return
      }

      if (mode === 'tv') {
        if (tvSubMode === 'channels') {
          if (!tvIsPlaying || !currentTvChannel) {
            window.playerBridge.clearDiscordPresence()
            return
          }
          const tvCountryCode = getTvChannelCountryCodes(currentTvChannel)[0] || currentTvChannel.country || ''
          const tvFlag = /^[A-Z]{2}$/.test(String(tvCountryCode || '').toUpperCase())
            ? countryFlagEmoji(tvCountryCode)
            : 'TV'
          window.playerBridge.updateDiscordPresence({
            type: 3,
            name: currentTvChannel.name || 'Kanał TV',
            details: tvCountryCode
              ? `${tvFlag} ${formatCountryCodeLabel(String(tvCountryCode).toUpperCase())}`
              : `${tvFlag} Kanał na żywo`,
            state: 'Music App TV',
            largeImageKey: currentTvChannel.logo || 'appicon',
            largeImageText: `${tvFlag} ${currentTvChannel.name || 'TV'}`,
            smallImageKey: 'appicon',
            smallImageText: 'Music App TV',
            startTimestamp: Date.now(),
          })
          return
        }

        if (tvSubMode === 'youtube') {
          if (!tvYtPlaying || !tvYoutubeUrl) {
            window.playerBridge.clearDiscordPresence()
            return
          }
          window.playerBridge.updateDiscordPresence({
            type: 3,
            name: 'YouTube (TV)',
            details: tvYtTitle || 'YouTube na żywo',
            state: 'Music App TV',
            largeImageKey: 'appicon',
            largeImageText: tvYtTitle || 'YouTube',
            smallImageKey: 'appicon',
            smallImageText: 'Music App TV',
            startTimestamp: Date.now(),
          })
          return
        }
      }

      window.playerBridge.clearDiscordPresence()
    }, 2000)
    return () => clearTimeout(timer)
  }, [
    mode,
    isTrackPlaying,
    isRadioPlaying,
    currentTrack,
    discordTrackSyncNonce,
    currentStation,
    radioNowPlaying,
    tvSubMode,
    tvIsPlaying,
    currentTvChannel,
    tvYtPlaying,
    tvYtTitle,
    tvYtThumbnail,
    tvYoutubeUrl,
  ])

  // ─── TV — ładowanie kanałów z iptv-org ───────────────────────────────────
  useEffect(() => {
    if (mode !== 'tv' || tvSubMode !== 'channels') return
    const cat = TV_CATEGORIES.find(c => c.id === tvCategoryId)
    if (!cat) return
    let cancelled = false
    if (tvM3uAbortRef.current) tvM3uAbortRef.current.abort()
    const ctrl = new AbortController()
    tvM3uAbortRef.current = ctrl
    setTvLoading(true)
    const curatedWithCountryCodes = (cat.curated || []).map((ch) => ({
      ...ch,
      countryCodes: getTvChannelCountryCodes(ch)
    }))
    setTvChannels(curatedWithCountryCodes)
    const countryFallbackUrls = (cat.id === 'all' && /^[A-Z]{2}$/.test(tvCountryFilter))
      ? [
        `https://iptv-org.github.io/iptv/countries/${tvCountryFilter.toLowerCase()}.m3u`,
        ...(tvCountryFilter === 'PL' ? ['https://iptv-org.github.io/iptv/languages/pol.m3u'] : [])
      ]
      : []
    const feedUrls = [...new Set([cat.url, ...(cat.extraUrls || []), ...countryFallbackUrls].filter(Boolean))]
    Promise.allSettled(feedUrls.map((url) => fetch(url, { signal: ctrl.signal }).then((r) => r.text())))
      .then((results) => {
        if (!cancelled) {
          const parsed = results.flatMap((entry, index) => {
            if (entry.status !== 'fulfilled') return []
            const sourceUrl = feedUrls[index] || ''
            const hintCountry = isLikelyPolishFeed(sourceUrl) ? 'PL' : ''
            return parseM3U(entry.value).map((ch) => ({
              ...ch,
              feedHintCountry: hintCountry,
            }))
          })
          const uniqueParsed = dedupeTvChannels(parsed)
          const categoryFiltered = cat.keywordFilter
            ? uniqueParsed.filter((ch) => cat.keywordFilter.test(`${ch.name || ''} ${ch.id || ''}`))
            : uniqueParsed
          const countryHintFiltered = Array.isArray(cat.countryHints) && cat.countryHints.length > 0
            ? categoryFiltered.filter((ch) => {
              if (cat.countryHints.includes('PL')) return isLikelyPolishTvChannel(ch)
              const channelCountries = getTvChannelCountryCodes(ch)
              return channelCountries.some((code) => cat.countryHints.includes(code))
            })
            : categoryFiltered
          // Deduplikuj: usuń kanały które już są w curated (po nazwie)
          const curatedNames = new Set(curatedWithCountryCodes.map(c => c.name.toLowerCase()))
          const extra = countryHintFiltered.filter(ch => !curatedNames.has(ch.name.toLowerCase()))
          setTvChannels(dedupeTvChannels([...curatedWithCountryCodes, ...extra]))
          setTvLoading(false)
        }
      })
      .catch(() => {
        if (!cancelled) {
          // Nawet bez sieci pokaż curated
          if (curatedWithCountryCodes.length > 0) setTvChannels(curatedWithCountryCodes)
          setTvLoading(false)
        }
      })
    return () => {
      cancelled = true
      ctrl.abort()
      if (tvM3uAbortRef.current === ctrl) tvM3uAbortRef.current = null
    }
  }, [mode, tvSubMode, tvCategoryId, tvCountryFilter])

  // ─── TV — ustaw głośność + auto-seek do live-15s przy załadowaniu ─────────
  useEffect(() => {
    if (mode !== 'tv' || tvSubMode !== 'channels' || !currentTvChannel) { setTvIsPlaying(false); return }
    setTvPlayerError(false)
    setTvIsPlaying(false)
    tvAutoRetryRef.current = 0
    setTvHasDvr(false)
    setTvSeekableStart(0)
    setTvSeekableEnd(0)
    setTvCurrentTime(0)
    const t = setTimeout(() => {
      const el = tvVideoRef.current
      if (!el) return
      el.volume = toEffectiveVolume(volumePercent, 'log')
      el.play?.().catch(() => {})
    }, 1500)
    return () => clearTimeout(t)
  }, [mode, tvSubMode, currentTvChannel, volumePercent])

  // ─── TV — DVR tracking (co 2s, żeby nie lagować) ─────────────────────────
  useEffect(() => {
    if (!tvIsPlaying) return
    const tick = () => {
      const el = tvVideoRef.current
      if (!el || el.seekable.length === 0) return
      const start = el.seekable.start(0)
      const end   = el.seekable.end(0)
      setTvCurrentTime(el.currentTime)
      const now = Date.now()
      if (Math.abs((tvLastProgressRef.current.time ?? 0) - el.currentTime) > 0.2) {
        tvLastProgressRef.current = { time: el.currentTime, at: now }
      } else if (now - (tvLastProgressRef.current.at || 0) > 15000) {
        // Stream stoi >15s mimo stanu playing — spróbuj auto-recovery.
        recoverTvStream()
        tvLastProgressRef.current.at = now
      }
      setTvSeekableStart(start)
      setTvSeekableEnd(end)
      setTvHasDvr(end - start > 20)
    }
    tick() // natychmiast przy starcie
    const interval = setInterval(tick, 2000)
    return () => clearInterval(interval)
  }, [tvIsPlaying, currentTvChannel, recoverTvStream])

  // Gdy opuszczasz TV/channels, zwolnij twardo zasoby elementu video.
  useEffect(() => {
    if (mode === 'tv' && tvSubMode === 'channels' && currentTvChannel) return
    if (tvRecoverTimerRef.current) {
      clearTimeout(tvRecoverTimerRef.current)
      tvRecoverTimerRef.current = null
    }
    const el = tvVideoRef.current
    if (!el) return
    try {
      el.pause?.()
      el.removeAttribute?.('src')
      el.src = ''
      el.load?.()
    } catch {}
  }, [mode, tvSubMode, currentTvChannel])

  useEffect(() => {
    return () => {
      if (tvRecoverTimerRef.current) clearTimeout(tvRecoverTimerRef.current)
      tvRecoverTimerRef.current = null
      if (tvM3uAbortRef.current) tvM3uAbortRef.current.abort()
      tvM3uAbortRef.current = null
    }
  }, [])

  // ─── TV YouTube — nasłuch wiadomości IFrame API ───────────────────────────
  useEffect(() => {
    if (tvSubMode !== 'youtube' || !tvYoutubeUrl) return
    function onMsg(e) {
      if (typeof e.data !== 'string') return
      try {
        const d = JSON.parse(e.data)
        if (d.event === 'initialDelivery' || d.event === 'infoDelivery') {
          const info = d.info || {}
          if (typeof info.currentTime === 'number') setTvYtCurrentTime(info.currentTime)
          if (typeof info.duration === 'number' && info.duration > 0) setTvYtDuration(info.duration)
          if (typeof info.playerState === 'number') setTvYtPlaying(info.playerState === 1)
          if (d.event === 'initialDelivery') {
            if (info.videoData?.title) setTvYtTitle(info.videoData.title)
            // Ustaw głośność aplikacji w playerze YouTube
            tvYtIframeRef.current?.contentWindow?.postMessage(
              JSON.stringify({ event: 'command', func: 'setVolume', args: [tvYtVolRef.current] }),
              'https://www.youtube-nocookie.com'
            )
          }
        }
      } catch {}
    }
    window.addEventListener('message', onMsg)
    return () => window.removeEventListener('message', onMsg)
  }, [tvSubMode, tvYoutubeUrl])

  // ─── TV YouTube — sync głośności z aplikacji ─────────────────────────────
  useEffect(() => { tvYtVolRef.current = volumePercent }, [volumePercent])
  useEffect(() => {
    if (tvSubMode !== 'youtube' || !tvYoutubeUrl) return
    tvYtIframeRef.current?.contentWindow?.postMessage(
      JSON.stringify({ event: 'command', func: 'setVolume', args: [volumePercent] }),
      'https://www.youtube-nocookie.com'
    )
  }, [volumePercent, tvSubMode, tvYoutubeUrl])

  // ─── TV YouTube — thumbnail z video ID ───────────────────────────────────
  useEffect(() => {
    if (!tvYoutubeUrl) { setTvYtTitle(''); setTvYtThumbnail(''); setTvYtCurrentTime(0); setTvYtDuration(0); setTvYtPlaying(false); return }
    const id = getYoutubeVideoId(tvYoutubeUrl)
    setTvYtThumbnail(id ? `https://img.youtube.com/vi/${id}/mqdefault.jpg` : '')
    setTvYtCurrentTime(0); setTvYtDuration(0); setTvYtPlaying(false); setTvYtTitle('')
  }, [tvYoutubeUrl])

  // ─── Historia odtwarzania (localStorage, 2 dni) ───────────────────────────
  useEffect(() => {
    if (!currentTrack?.id) return
    setTrackHistory((prev) => {
      const entry = { track: currentTrack, ts: Date.now() }
      const updated = [entry, ...prev.filter((e) => e.track.id !== currentTrack.id)].slice(0, 40)
      saveHistory(updated)
      return updated
    })
  }, [currentTrack])

  // ─── Podpowiedzi w wyszukiwarce ───────────────────────────────────────────
  useEffect(() => {
    if (searchTerm.length < 3 || !window.playerBridge?.searchYoutube) {
      setSuggestions([])
      return
    }
    const timer = setTimeout(async () => {
      try {
        const raw = await window.playerBridge.searchYoutube(searchTerm)
        setSuggestions(filterPlayableTracks(raw).slice(0, 6))
      } catch {
        setSuggestions([])
      }
    }, 400)
    return () => clearTimeout(timer)
  }, [searchTerm])

  // ─── Auto-scroll do aktywnego utworu ─────────────────────────────────────
  useEffect(() => {
    if (mode !== 'player') return
    activeTrackRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [currentTrack, mode])

  useEffect(() => {
    const trackUrl = String(currentTrack?.url || '').trim()
    if (mode !== 'player' || !trackUrl) {
      setTrackStreamUrl('')
      return
    }
    setTrackStreamUrl(trackUrl)
    setTrackError('')
  }, [mode, currentTrack?.id, currentTrack?.url])

  const activeGenre = useMemo(
    () => genres.find((genre) => genre.id === genreId) ?? genres[0],
    [genreId],
  )

  const radioFavorites = useMemo(
    () => dedupeById(favorites.filter((entry) => entry.type === 'radio').map((entry) => entry.item)),
    [favorites],
  )

  const trackFavorites = useMemo(
    () => dedupeById(favorites.filter((entry) => entry.type === 'player').map((entry) => entry.item)),
    [favorites],
  )

  const genreScopedStations = useMemo(
    () => dedupeStations(dedupeById([...stations, ...countryBoostStations])),
    [countryBoostStations, stations],
  )

  const countryOptions = useMemo(() => {
    const options = genreScopedStations
      .filter((station) => station.countryCode)
      .map((station) => ({
        code: station.countryCode,
        label: station.country,
      }))

    return dedupeById(options.map((option) => ({ id: option.code, ...option }))).sort((left, right) =>
      left.label.localeCompare(right.label, 'pl'),
    )
  }, [genreScopedStations])

  const allTracks = searchResults.length > 0 ? searchResults : curatedTracks

  const visibleStations = useMemo(() => {
    const source = libraryView === 'favorites' ? radioFavorites : genreScopedStations

    let filtered = source

    if (countryFilter !== 'ALL') {
      if (libraryView === 'favorites') {
        filtered = source.filter((station) => station.countryCode === countryFilter)
      } else {
        const merged = dedupeStations(dedupeById([...source, ...countryBoostStations]))
        filtered = merged.filter((station) => station.countryCode === countryFilter)
      }
    }

    return sortStationsByFamily(filtered)
  }, [countryBoostStations, countryFilter, genreScopedStations, libraryView, radioFavorites])

  const filteredStations = useMemo(() => {
    const term = stationSearchTerm.trim().toLowerCase()
    const genre = RADIO_GENRES.find((g) => g.id === radioTagFilter)

    let result = visibleStations

    if (genre && genre.tags) {
      result = result.filter((station) => {
        const tags = (station.tags || '').toLowerCase()
        return genre.tags.some((t) => tags.includes(t))
      })
    }

    if (term) {
      result = result.filter((station) => {
        const name = (station.name || '').toLowerCase()
        const family = normalizeStationFamilyName(station.name)
        const tags = (station.tags || '').toLowerCase()
        return name.includes(term) || family.includes(term) || tags.includes(term)
      })
    }

    return result
  }, [stationSearchTerm, radioTagFilter, visibleStations])

  const tvCountryOptions = useMemo(() => {
    const fromChannels = tvChannels.flatMap((ch) => getTvChannelCountryCodes(ch))
    const merged = [...new Set([...fromChannels, ...TV_COMMON_COUNTRY_CODES])]
    return merged
      .filter((code) => /^[A-Z]{2}$/.test(code))
      .sort((a, b) => formatCountryCodeLabel(a).localeCompare(formatCountryCodeLabel(b), 'pl'))
  }, [tvChannels])

  const tvVisibleCountryOptions = useMemo(() => {
    const q = normalizeCountryToken(tvCountrySearch)
    if (!q) return tvCountryOptions
    return tvCountryOptions.filter((code) => {
      const label = normalizeCountryToken(formatCountryCodeLabel(code))
      return code.toLowerCase().includes(q) || label.includes(q)
    })
  }, [tvCountryOptions, tvCountrySearch])

  // Reset widocznej liczby stacji gdy lista się zmienia
  useEffect(() => {
    setVisibleStationCount(40)
  }, [stationSearchTerm, radioTagFilter, countryFilter, libraryView])

  // IntersectionObserver — dokładaj 40 stacji gdy sentinel wchodzi w viewport
  useEffect(() => {
    const sentinel = stationListSentinelRef.current
    const rootEl = libraryListRef.current
    if (!sentinel || !rootEl) return
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setVisibleStationCount((n) => n + 40)
        }
      },
      { root: rootEl, threshold: 0 },
    )
    observer.observe(sentinel)
    return () => observer.disconnect()
  }, [filteredStations.length])

  const knownRadioStations = useMemo(
    () => dedupeStations(dedupeById([...stations, ...countryBoostStations, ...radioFavorites])),
    [countryBoostStations, radioFavorites, stations],
  )

  const visibleTracks = useMemo(
    () => applyFilters(libraryView === 'favorites' ? trackFavorites : allTracks, filters),
    [allTracks, libraryView, trackFavorites, filters],
  )
  // Przewiń na górę i resetuj stronę gdy zmienia się zawartość
  useEffect(() => {
    if (libraryListRef.current) libraryListRef.current.scrollTop = 0
    setTrackPage(0)
  }, [allTracks, filters, libraryView])

  // Szybsze i płynne scrollowanie listy
  useEffect(() => {
    const el = libraryListRef.current
    if (!el) return
    let target = el.scrollTop
    let raf = null
    let scrollbarDragging = false

    const step = () => {
      const diff = target - el.scrollTop
      if (Math.abs(diff) < 1) { el.scrollTop = target; raf = null; return }
      el.scrollTop += diff * 0.18
      raf = requestAnimationFrame(step)
    }

    const onWheel = (e) => {
      e.preventDefault()
      target = Math.max(0, Math.min(el.scrollHeight - el.clientHeight, target + e.deltaY * 1.5))
      if (raf) return
      raf = requestAnimationFrame(step)
    }

    // Wykryj kliknięcie na scrollbarze (jest za clientWidth)
    const onPointerDown = (e) => {
      if (e.offsetX > el.clientWidth) {
        scrollbarDragging = true
        if (raf) { cancelAnimationFrame(raf); raf = null }
        target = el.scrollTop
      }
    }
    const onPointerUp = () => { scrollbarDragging = false }

    // Sync target gdy natywny scroll (klawiatura, touch, scrollbar drag)
    const onScroll = () => {
      if (scrollbarDragging) { target = el.scrollTop; return }
      // wheel-driven scroll: target już ustawiony, ignoruj
    }

    el.addEventListener('wheel', onWheel, { passive: false })
    el.addEventListener('scroll', onScroll, { passive: true })
    el.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('pointerup', onPointerUp)
    return () => {
      el.removeEventListener('wheel', onWheel)
      el.removeEventListener('scroll', onScroll)
      el.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('pointerup', onPointerUp)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [])

  // Auto-przesuń stronę gdy aktywny utwór jest poza widocznym zakresem
  useEffect(() => {
    if (!currentTrack || mode !== 'player') return
    const idx = visibleTracks.findIndex(t => t.id === currentTrack.id)
    if (idx < 0) return
    const page = Math.floor(idx / PAGE_SIZE)
    setTrackPage(p => p === page ? p : page)
  }, [currentTrack?.id])

  const activeItem = mode === 'radio' ? currentStation : currentTrack
  const currentRadioStreamEntry = stationStreams[stationStreamIndex] || null
  const currentRadioStreamUrl = currentRadioStreamEntry?.url || currentStation?.url || ''

  // ─── Ping do stacji radiowej ──────────────────────────────────────────────
  const [pingMs, setPingMs] = useState(null)
  useEffect(() => {
    if (mode !== 'radio' || !currentRadioStreamUrl) { setPingMs(null); return }
    let cancelled = false
    async function doPing() {
      const url = currentRadioStreamUrl
      const t0 = performance.now()
      try {
        const ctrl = new AbortController()
        const timeout = setTimeout(() => ctrl.abort(), 5000)
        await fetch(url, { method: 'HEAD', signal: ctrl.signal, cache: 'no-store' })
        clearTimeout(timeout)
        if (!cancelled) setPingMs(Math.round(performance.now() - t0))
      } catch {
        if (!cancelled) setPingMs(-1)
      }
    }
    doPing()
    const interval = setInterval(doPing, 10000)
    return () => { cancelled = true; clearInterval(interval) }
  }, [mode, currentRadioStreamUrl])

  const effectiveVolume = useMemo(() => toEffectiveVolume(volumePercent, 'log'), [volumePercent])
  const favoriteKey = activeItem ? `${mode}:${activeItem.id}` : ''
  const isFavorite = favoriteKey ? favorites.some((entry) => entry.key === favoriteKey) : false
  const currentTitle = activeItem?.title || activeItem?.name || 'Wybierz coś do odpalenia'
  const isRadioVisualLoading = mode === 'radio' && (radioLoading || isSwitchingStationStream || isRadioBuffering)
  const shouldShowRadioErrorStatus = mode === 'radio' && Boolean(radioError) && !isRadioVisualLoading
  const fallbackStatusMatch = shouldShowRadioErrorStatus
    ? String(radioError).match(/^Radio\s+(.+?)\s+nie działa, odpalamy stację podstawową\.?$/i)
    : null
  const fallbackStationName = fallbackStatusMatch?.[1] || ''
  const isAlreadyOnStationStatus = /^Już jesteś na tej stacji\.?$/i.test(String(radioError || '').trim())
  const radioVisualizerStatus = shouldShowRadioErrorStatus
    ? radioError
    : (!currentStation
    ? 'Wybierz stację'
    : (isRadioVisualLoading ? 'Ładowanie stacji...' : (!isRadioPlaying ? 'Radio zatrzymane' : '')))

  const playerArt = mode === 'radio'
    ? safeArt(currentStation?.favicon, currentStation?.name || activeGenre.label, 'radio')
    : safeArt(currentTrack?.thumbnail, currentTrack?.title || activeGenre.label, 'track')

  const playerFlag = mode === 'radio' ? countryFlagEmoji(currentStation?.countryCode) : 'YT'
  const shouldScrollTitle = currentTitle.length > 42

  useEffect(() => {
    localStorage.setItem('hiphop-player-favorites', JSON.stringify(favorites))
  }, [favorites])

  // Zapisuj głośność do localStorage przy każdej zmianie + synchronizuj dźwięki UI
  useEffect(() => {
    localStorage.setItem('hiphop-player-volume', String(volumePercent))
    setUiVolume(volumePercent)
  }, [volumePercent])


  // Global radio search (radio-browser.info, cały świat)
  useEffect(() => {
    if (!radioGardenMode) return
    clearTimeout(rgDebounceRef.current)
    const q = stationSearchTerm.trim()
    const genre = RADIO_GENRES.find(g => g.id === radioTagFilter)
    const tagQuery = genre?.tags?.[0] || ''
    const fullQuery = [q, tagQuery].filter(Boolean).join(' ')
    if (!fullQuery) { setRgResults([]); return }
    rgDebounceRef.current = setTimeout(async () => {
      setRgLoading(true)
      try {
        const params = { name: fullQuery, limit: '80', hidebroken: 'false', order: 'clickcount', reverse: 'true' }
        if (rgCountry) params.countrycode = rgCountry
        const raw = await fetchStationsFromMirrors(params)
        setRgResults(dedupeById(raw.filter(s => s.urlResolved || s.url).map(normalizeStation).filter(Boolean)))
      } catch { setRgResults([]) }
      finally { setRgLoading(false) }
    }, 400)
  }, [stationSearchTerm, radioGardenMode, rgCountry, radioTagFilter])

  // Zapisuj ostatnią stację do localStorage przy każdej zmianie currentStation
  useEffect(() => {
    if (currentStation && currentStation.id) {
      localStorage.setItem('hiphop-player-last-station', JSON.stringify(currentStation))
    }
  }, [currentStation])

  useEffect(() => {
    effectiveVolumeRef.current = effectiveVolume

    if (audioRef.current) {
      // Gdy gain node jest aktywny, on kontroluje głośność — audio element musi być na 1
      // żeby nie mnożyć głośności przez siebie (effectiveVolume * effectiveVolume = effectiveVolume²)
      audioRef.current.volume = (radioGainNodeRef.current && effectiveVolume > 0) ? 1 : effectiveVolume
    }

    if (radioAudioContextRef.current && radioGainNodeRef.current) {
      const now = radioAudioContextRef.current.currentTime
      radioGainNodeRef.current.gain.cancelScheduledValues(now)
      radioGainNodeRef.current.gain.setTargetAtTime(effectiveVolume, now, 0.05)
    }
  }, [effectiveVolume])

  useEffect(() => {
    let ignore = false

    async function loadStations() {
      setRadioLoading(true)
      setRadioError('')

      try {
        const responses = await Promise.all(
          activeGenre.radioQueries.map(async (query) => {
            return fetchStationsFromMirrors({
              limit: '80',
              ...query,
            })
          }),
        )

        const normalized = dedupeStations(dedupeById(
          responses
            .flat()
            .filter((station) => station.urlResolved || station.url)
            .map(normalizeStation)
            .filter(Boolean),
        )).slice(0, 220)

        if (!ignore) {
          setStations(normalized)
          setCurrentStation((previous) => {
            const selected = pickPreferredStation(normalized, previous)
            const plan = buildStationPlaybackCandidates(selected, normalized)

            setStationStreams(plan.entries)
            setStationStreamIndex(0)
            setPrimaryStationStreamCount(plan.primaryCount)

            return selected
          })

          if (normalized.length === 0) {
            setRadioError('Nie znalazłem stacji w tym klimacie. Spróbuj inny gatunek.')
          }
        }
      } catch {
        if (!ignore) {
          setRadioError('Nie udało się pobrać stacji dla tego klimatu.')
          setStations([])
          setCurrentStation(null)
          setStationStreams([])
          setStationStreamIndex(0)
          setPrimaryStationStreamCount(0)

        }
      } finally {
        if (!ignore) {
          setRadioLoading(false)
        }
      }
    }

    loadStations()

    return () => {
      ignore = true
    }
  }, [activeGenre])

  useEffect(() => {
    let ignore = false

    async function loadCountryBoostStations() {
      if (countryFilter === 'ALL' || libraryView === 'favorites') {
        setCountryBoostStations([])
        return
      }

      try {
        const response = await fetchStationsFromMirrors({
          countrycode: countryFilter,
          limit: '300',
          order: 'clickcount',
          reverse: 'true',
          hidebroken: 'false',
        })

        const extraByName = countryFilter === 'PL'
          ? await Promise.all([
            fetchStationsFromMirrors({ name: 'VOX FM', countrycode: 'PL', limit: '80', hidebroken: 'false' }),
            fetchStationsFromMirrors({ name: 'Radio VOX', countrycode: 'PL', limit: '80', hidebroken: 'false' }),
          ])
          : []

        const boostedResponse = [...response, ...extraByName.flat()]

        const fromApi = dedupeStations(dedupeById(
          boostedResponse
            .filter((station) => station.urlResolved || station.url)
            .map(normalizeStation)
            .filter(Boolean),
        ))

        const curated = countryFilter === 'PL' ? CURATED_PL_STATIONS : []
        const normalized = dedupeStations(dedupeById([...curated, ...fromApi])).slice(0, 300)

        if (!ignore) {
          setCountryBoostStations(normalized)
        }
      } catch {
        if (!ignore) {
          setCountryBoostStations([])
        }
      }
    }

    loadCountryBoostStations()

    return () => {
      ignore = true
    }
  }, [countryFilter, libraryView])

  useEffect(() => {
    let ignore = false

    async function loadCuratedTracks() {
      if (!window.playerBridge?.searchYoutube) {
        setCuratedTracks([])
        setTrackError('Wyszukiwanie YouTube działa tylko po uruchomieniu przez Electron.')
        return
      }

      setTrackLoading(true)
      setTrackError('')

      try {
        const q1 = curatedTracksKey === 0
          ? 'muzyka popular official audio'
          : buildFilteredQuery(filtersRef.current)
        const q2 = curatedTracksKey === 0
          ? 'music popular official video'
          : buildFilteredQuery({ ...filtersRef.current, era: 'all' })
        const eraOptions = curatedTracksKey === 0 ? {} : getEraDateRange(filtersRef.current.era)
        const [r1, r2] = await Promise.all([
          window.playerBridge.searchYoutube(q1, eraOptions),
          window.playerBridge.searchYoutube(q2, {}),
        ])
        const found = dedupeById(filterPlayableTracks([...r1, ...r2]))

        if (!ignore) {
          const shuffled = spreadByAuthor(shuffleArray(found))
          setCuratedTracks(shuffled)
          setSearchResults([])
          setCurrentTrack(shuffled[0] ?? null)
          setPreviousTracks([])
          setActiveTrackQuery(q1)

          if (found.length === 0) {
            setTrackError('Nie znalazłem pojedynczych utworów dla tego klimatu.')
          }
        }
      } catch {
        if (!ignore) {
          setTrackError('Nie udało się pobrać wyników YouTube.')
          setCuratedTracks([])
          setCurrentTrack(null)
        }
      } finally {
        if (!ignore) {
          setTrackLoading(false)
        }
      }
    }

    loadCuratedTracks()

    return () => {
      ignore = true
    }
  }, [activeGenre, curatedTracksKey])


  useEffect(() => {
    if (mode === 'radio') {
      setIsTrackPlaying(false)
      setTrackTime(0)
      return
    }

    audioRef.current?.pause()
    setIsRadioPlaying(false)
    setIsRadioBuffering(false)
  }, [mode])

  useEffect(() => {
    if (!audioRef.current || !currentRadioStreamUrl) {
      return
    }

    audioRef.current.src = currentRadioStreamUrl

    if (radioStallTimeoutRef.current) clearTimeout(radioStallTimeoutRef.current)

    if (mode === 'radio' && isRadioPlaying) {
      audioRef.current.play().catch(() => {
        tryNextStationStream()
      })
    }
  }, [currentRadioStreamUrl, isRadioPlaying, mode])

  useEffect(() => {
    const audioElement = audioRef.current

    function disconnectAudioMotion() {
      if (audioMotionSourceRef.current && audioMotionRef.current) {
        try { audioMotionRef.current.disconnectInput(audioMotionSourceRef.current) } catch {}
        audioMotionSourceRef.current = null
      }
    }

    // ── TRYB PLAYER ─────────────────────────────────────────────────────────
    // Loopback stream dla player mode jest zarządzany przez osobny useEffect([mode])
    if (mode !== 'radio') return

    // ── RADIO ZATRZYMANE / BRAK ELEMENTU ────────────────────────────────────
    if (!audioElement || !isRadioPlaying) {
      disconnectAudioMotion()
      return
    }

    // ── RADIO GRA ────────────────────────────────────────────────────────────
    let cancelled = false

    async function startAudioReactiveVisualizer() {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext
      if (!AudioContextClass) return

      if (!radioAudioContextRef.current) {
        radioAudioContextRef.current = new AudioContextClass()
      }
      const context = radioAudioContextRef.current

      if (context.state === 'suspended') {
        try { await context.resume() } catch { return }
      }

      if (!radioSourceNodeRef.current) {
        try {
          radioSourceNodeRef.current = context.createMediaElementSource(audioElement)
        } catch {
          radioSourceNodeRef.current = null
        }
      }

      if (!radioAnalyserRef.current) {
        const analyser = context.createAnalyser()
        analyser.fftSize = 2048
        analyser.smoothingTimeConstant = 0.12
        analyser.minDecibels = -110
        analyser.maxDecibels = -18
        radioAnalyserRef.current = analyser
      }

      if (!radioCompressorRef.current) {
        const compressor = context.createDynamicsCompressor()
        compressor.threshold.value = -18
        compressor.knee.value = 12
        compressor.ratio.value = 4
        compressor.attack.value = 0.015
        compressor.release.value = 0.2
        radioCompressorRef.current = compressor
      }

      if (!radioGainNodeRef.current) {
        const gainNode = context.createGain()
        gainNode.gain.value = effectiveVolumeRef.current
        radioGainNodeRef.current = gainNode
      }

      if (radioSourceNodeRef.current && radioAnalyserRef.current && radioCompressorRef.current && radioGainNodeRef.current) {
        try {
          radioSourceNodeRef.current.connect(radioCompressorRef.current)
          radioCompressorRef.current.connect(radioAnalyserRef.current)
          radioAnalyserRef.current.connect(radioGainNodeRef.current)
          radioGainNodeRef.current.connect(context.destination)
        } catch { /* already connected */ }
      }

      if (radioGainNodeRef.current) {
        const now = context.currentTime
        radioGainNodeRef.current.gain.cancelScheduledValues(now)
        radioGainNodeRef.current.gain.setValueAtTime(effectiveVolumeRef.current, now)
      }
      if (audioRef.current) audioRef.current.volume = 1

      // Bridge audio do audiomotion przez MediaStreamDestinationNode
      if (cancelled) return
      if (radioCompressorRef.current && audioMotionRef.current) {
        if (!radioVizStreamDestRef.current) {
          radioVizStreamDestRef.current = context.createMediaStreamDestination()
          // Podłącz wizualizer przed gain nodem (po kompresorze) — niezależny od głośności
          radioCompressorRef.current.connect(radioVizStreamDestRef.current)
        }
        disconnectAudioMotion()
        const amCtx = audioMotionRef.current.audioCtx
        if (amCtx.state === 'suspended') { try { await amCtx.resume() } catch {} }
        const src = amCtx.createMediaStreamSource(radioVizStreamDestRef.current.stream)
        audioMotionRef.current.connectInput(src)
        audioMotionSourceRef.current = src
      }
    }

    startAudioReactiveVisualizer()

    return () => {
      cancelled = true
      disconnectAudioMotion()
    }
  }, [isRadioPlaying, mode, currentRadioStreamUrl])

  // ── PLAYER MODE: loopback audio → wizualizer (podłącz gdy gra, odłącz gdy pauza) ──
  useEffect(() => {
    if (mode !== 'player') {
      if (loopbackStreamRef.current) {
        loopbackStreamRef.current.getTracks().forEach(t => t.stop())
        loopbackStreamRef.current = null
      }
      if (audioMotionRef.current && audioMotionSourceRef.current) {
        try { audioMotionRef.current.disconnectInput(audioMotionSourceRef.current) } catch {}
        audioMotionSourceRef.current = null
      }
      return
    }

    if (!isTrackPlaying) {
      if (audioMotionRef.current && audioMotionSourceRef.current) {
        try { audioMotionRef.current.disconnectInput(audioMotionSourceRef.current) } catch {}
        audioMotionSourceRef.current = null
      }
      if (loopbackStreamRef.current) {
        loopbackStreamRef.current.getTracks().forEach(t => t.stop())
        loopbackStreamRef.current = null
      }
      return
    }

    if (audioMotionSourceRef.current) return

    let cancelled = false

    async function connectLoopback() {
      try {
        let stream = loopbackStreamRef.current
        if (!stream) {
          stream = await navigator.mediaDevices.getDisplayMedia({ audio: true, video: { width: 1, height: 1 } })
          if (cancelled) { stream.getTracks().forEach(t => t.stop()); return }
          stream.getVideoTracks().forEach(t => t.stop())
          loopbackStreamRef.current = stream
        }
        const amCtx = audioMotionRef.current?.audioCtx
        if (!amCtx || !audioMotionRef.current || cancelled) return
        if (amCtx.state === 'suspended') { try { await amCtx.resume() } catch {} }
        const src = amCtx.createMediaStreamSource(stream)
        audioMotionRef.current.connectInput(src)
        audioMotionSourceRef.current = src
      } catch (e) {
        console.warn('[loopback]', e)
      }
    }

    connectLoopback()
    return () => { cancelled = true }
  }, [isTrackPlaying, mode])

  useEffect(() => {
    let disposed = false
    let pollTimer = null

    if (mode !== 'radio' || !currentRadioStreamUrl) {
      setRadioNowPlaying('')
      setRadioPlayHistory([])
      prevRadioNowPlayingRef.current = ''
      return undefined
    }

    async function pullNowPlaying() {
      if (!window.playerBridge?.getRadioNowPlaying) {
        return
      }

      try {
        const title = await window.playerBridge.getRadioNowPlaying({
          streamUrl: currentRadioStreamUrl,
          stationId: currentStation?.id,
        })

        if (disposed) {
          return
        }

        const nextTitle = String(title || '').trim()
        if (nextTitle !== prevRadioNowPlayingRef.current) {
          setRadioNowPlayingAt(nextTitle ? new Date() : null)
        }
        setRadioNowPlaying(nextTitle)
      } catch {
        if (!disposed) {
          setRadioNowPlaying('')
          setRadioNowPlayingAt(null)
        }
      }

      if (!disposed) {
        pollTimer = window.setTimeout(pullNowPlaying, 30000)
      }
    }

    setRadioPlayHistory([])
    prevRadioNowPlayingRef.current = ''
    setRadioNowPlaying('')
    setRadioNowPlayingAt(null)
    pullNowPlaying()

    return () => {
      disposed = true

      if (pollTimer) {
        window.clearTimeout(pollTimer)
      }
    }
  }, [currentRadioStreamUrl, currentStation?.id, currentStation?.lastSong, mode])

  // Auto-recast to active TV when station / stream changes
  useEffect(() => {
    const dev = tvActiveDeviceRef.current
    if (!dev || !currentRadioStreamUrl || !currentStation) return
    const key = `${currentRadioStreamUrl}|${currentStation.id}`
    if (key === tvLastCastKeyRef.current) return
    tvLastCastKeyRef.current = key
    const t = setTimeout(() => {
      window.playerBridge?.tvCast?.({
        ip:          dev.ip,
        port:        dev.port,
        streamUrl:   currentRadioStreamUrl,
        stationName: currentStation.name,
        stationArt:  currentStation.favicon || '',
        currentSong: radioNowPlayingRef.current || '',  // ref = always fresh
      }).catch?.(() => {})
    }, 700)
    return () => clearTimeout(t)
  }, [currentRadioStreamUrl, currentStation?.id])

  // Keep radioNowPlayingRef in sync so auto-recast stale closure has current value
  useEffect(() => { radioNowPlayingRef.current = radioNowPlaying }, [radioNowPlaying])

  // Note: Chromecast does not support metadata-only updates (no LOAD = no title update).
  // Updating metadata via LOAD restarts the stream (audio gap). We skip this intentionally.
  // Station changes are handled by the effect above (full recast on URL/id change).

  // Auto-recast YouTube track when song changes and TV is connected
  useEffect(() => {
    if (!tvActiveDeviceRef.current || !currentTrack?.url || mode !== 'player') return
    const dev = tvActiveDeviceRef.current
    // Pause local briefly so TV has time to buffer (avoids ~1.5s desync)
    setIsTrackPlaying(false)
    const resumeTimer = setTimeout(() => setIsTrackPlaying(true), 1500)
    const currentIndex = visibleTracks.findIndex(t => t.id === currentTrack.id)
    const prevTrack = currentIndex > 0 ? visibleTracks[currentIndex - 1] : null
    const nextTrack = currentIndex >= 0 && currentIndex < visibleTracks.length - 1 ? visibleTracks[currentIndex + 1] : null
    window.playerBridge?.tvCastYt?.({
      ip:         dev.ip,
      port:       dev.port,
      youtubeUrl: currentTrack.url,
      title:      currentTrack.title || 'YouTube',
      author:     currentTrack.author || '',
      artUrl:     currentTrack.thumbnail || currentTrack.art || '',
      prevTrack:  prevTrack ? { url: prevTrack.url, title: prevTrack.title, author: prevTrack.author, thumbnail: prevTrack.thumbnail || prevTrack.art } : null,
      nextTrack:  nextTrack ? { url: nextTrack.url, title: nextTrack.title, author: nextTrack.author, thumbnail: nextTrack.thumbnail || nextTrack.art } : null,
    }).catch?.(() => {})
    return () => clearTimeout(resumeTimer)
  }, [currentTrack?.id])

  useEffect(() => {
    if (!radioNowPlaying) {
      prevRadioNowPlayingRef.current = ''
      return
    }
    if (prevRadioNowPlayingRef.current && radioNowPlaying !== prevRadioNowPlayingRef.current) {
      const old = prevRadioNowPlayingRef.current
      const stationName = String(currentStation?.name || '').toLowerCase().trim()
      const isStationName = stationName && old.toLowerCase().trim().includes(stationName)
      if (!isStationName) {
        setRadioPlayHistory([old])
      }
    }
    prevRadioNowPlayingRef.current = radioNowPlaying
  }, [radioNowPlaying, currentStation?.name])

  useEffect(() => {
    if (mode !== 'radio' || !radioError) {
      return undefined
    }

    const timer = window.setTimeout(() => {
      setRadioError('')
    }, 5200)

    return () => {
      window.clearTimeout(timer)
    }
  }, [radioError, mode])

  useEffect(() => {
    if (mode !== 'player' || !trackError) {
      return undefined
    }

    const timer = window.setTimeout(() => {
      setTrackError('')
    }, 5200)

    return () => {
      window.clearTimeout(timer)
    }
  }, [trackError, mode])

  // Preload 20 kolejnych utworów gdy dojdziemy do ostatniego w liście
  useEffect(() => {
    if (mode !== 'player' || !currentTrack || loadingMoreTracks) return
    const idx = visibleTracks.findIndex((t) => t.id === currentTrack.id)
    if (idx !== visibleTracks.length - 1 || visibleTracks.length === 0) return
    const key = `${currentTrack.id}-${visibleTracks.length}`
    if (preloadedForRef.current === key) return
    preloadedForRef.current = key
    loadMoreTracks(20).catch(() => {})
  }, [currentTrack?.id, visibleTracks.length, loadingMoreTracks, mode])

  // Interwał czasu — śledź pozycję odtwarzania
  useEffect(() => {
    if (mode !== 'player') return undefined
    const interval = window.setInterval(() => {
      const player = playerRef.current
      if (!player) return
      const nextTime = Number(player.currentTime ?? 0)
      const nextDuration = Number(player.duration ?? 0)
      if (Number.isFinite(nextTime) && !isSeekingRef.current) {
        trackTimeRef.current = nextTime
        setTrackTime(nextTime)
      }
      if (Number.isFinite(nextDuration) && nextDuration > 0) setTrackDuration(nextDuration)
    }, 1000)
    return () => window.clearInterval(interval)
  }, [mode])

  function showSessionToast(msg) {
    setSessionToast(msg)
    clearTimeout(sessionToastTimerRef.current)
    sessionToastTimerRef.current = setTimeout(() => setSessionToast(''), 2800)
  }

  function handleCopyCode() {
    navigator.clipboard?.writeText(sessionCode)
    setCodeCopied(true)
    clearTimeout(codeCopiedTimerRef.current)
    codeCopiedTimerRef.current = setTimeout(() => setCodeCopied(false), 2000)
  }

  function handleSuggest(item) {
    addToQueue(item)
    setSuggestedIds(prev => new Set(prev).add(item.id))
    showSessionToast(`Zasugerowano: ${item.title}`)
  }

  // Zwraca true jeśli akcja jest dozwolona; false + toast jeśli zablokowana
  function checkPerm(perm) {
    if (!inSession || isHost) return true
    if (myPermissions[perm]) return true
    const labels = { canPlay: 'uprawnienia moderatora', canSkip: 'uprawnienia moderatora', canAdd: 'uprawnienia moderatora' }
    showSessionToast(`Tylko host może ${labels[perm] ?? 'to zrobić'} — poproś o uprawnienia`)
    return false
  }

  function updateMode(nextMode, remote = false) {
    if (!remote && inSession && !isHost && nextMode !== mode) {
      showSessionToast('Tylko host może zmieniać zakładki podczas sesji')
      return
    }
    // Opuszczamy zakładkę TV — zatrzymaj expand/fullscreen i zwolnij RAM
    if (mode === 'tv' && nextMode !== 'tv') {
      if (tvRecoverTimerRef.current) {
        clearTimeout(tvRecoverTimerRef.current)
        tvRecoverTimerRef.current = null
      }
      if (tvM3uAbortRef.current) {
        tvM3uAbortRef.current.abort()
        tvM3uAbortRef.current = null
      }
      const el = tvVideoRef.current
      if (el) {
        try {
          el.pause?.()
          el.removeAttribute?.('src')
          el.src = ''
          el.load?.()
        } catch {}
      }
      if (tvExpandMode !== 'normal') {
        window.playerBridge?.setWindowFullscreen?.(false)
      }
      setTvExpandMode('normal')
      setTvChannels([])
      setCurrentTvChannel(null)
      setTvIsPlaying(false)
      setTvStreamNonce(0)
      setTvYoutubeUrl('')
      setTvYoutubeInput('')
    }
    setMode(nextMode)
    if (nextMode === 'radio') setLyricsVisible(false)
    localStorage.setItem('hiphop-player-mode', nextMode)
    setLibraryView('all')
    setStationSearchTerm('')
    if (!remote && inSession) notifyAction('modeChange', { mode: nextMode })
  }

  function applyTvYoutubeUrl(nextUrl, remote = false) {
    if (!remote && !checkPerm('canAdd')) return
    const clean = (nextUrl || '').trim()
    setTvYoutubeInput(clean)
    if (!isValidYoutubeUrl(clean)) return
    setTvSubMode('youtube')
    setCurrentTvChannel(null)
    setTvYoutubeUrl(clean)
    setTvPlayerError(false)
    if (!remote && inSession) notifyAction('tvStateChange', { subMode: 'youtube', youtubeUrl: clean })
  }

  // Zapisuj tryb do localStorage przy każdej zmianie
  useEffect(() => {
    localStorage.setItem('hiphop-player-mode', mode)
  }, [mode])

  // Zapisuj filtry do localStorage przy każdej zmianie
  useEffect(() => {
    localStorage.setItem('hiphop-player-trackfilters', JSON.stringify(filters))
  }, [filters])

  async function handleTrackSearch(event) {
    event.preventDefault()

    if (!searchTerm.trim()) return

    if (!window.playerBridge?.searchYoutube) {
      setTrackError('Wyszukiwanie YouTube działa tylko po uruchomieniu przez Electron.')
      return
    }

    setTrackLoading(true)
    setTrackError('')

    // Wykryj link do playlisty YouTube — załaduj wszystkie utwory
    const plId = extractYoutubePlaylistId(searchTerm.trim())
    if (plId && window.playerBridge.getPlaylist) {
      try {
        const result = await window.playerBridge.getPlaylist(plId)
        const tracks = Array.isArray(result) ? result : (result?.tracks ?? [])
        const err = result?.error
        if (tracks.length > 0) {
          const filtered = filterPlayableTracks(tracks)
          setSearchResults(filtered)
          setActiveTrackQuery(`Playlista (${filtered.length} utworów)`)
          selectTrack(filtered[0], true, false)
          if (err && tracks.length < 500) setTrackError(`Wczytano ${filtered.length} z możliwych — reszta niedostępna.`)
        } else {
          if (err === 'quota') setTrackError('Przekroczono dzienny limit API YouTube. Spróbuj za kilka godzin.')
          else if (err === 'private') setTrackError('Playlista jest prywatna lub niedostępna.')
          else if (err === 'not_found') setTrackError('Nie znaleziono playlisty pod tym adresem.')
          else setTrackError('Nie udało się załadować playlisty. Sprawdź link i spróbuj ponownie.')
        }
      } catch {
        setTrackError('Błąd połączenia podczas ładowania playlisty.')
      } finally {
        setTrackLoading(false)
      }
      return
    }

    // Wykryj link YouTube — załaduj konkretne wideo (działa też dla live)
    const ytId = extractYoutubeId(searchTerm.trim())
    if (ytId && window.playerBridge.getVideoById) {
      try {
        const video = await window.playerBridge.getVideoById(ytId)
        if (video) {
          setSearchResults([video])
          setCurrentTrack(video)
          setPreviousTracks([])
          setActiveTrackQuery('')
        } else {
          setTrackError('Nie znaleziono wideo pod tym linkiem.')
        }
      } catch {
        setTrackError('Nie udało się pobrać informacji o wideo.')
      } finally {
        setTrackLoading(false)
      }
      return
    }

    try {
      const raw = await window.playerBridge.searchYoutube(searchTerm)
      const found = filterPlayableTracks(raw)
      setSearchResults(found)
      setActiveTrackQuery(searchTerm)

      if (found.length === 0) {
        setTrackError('Brak krótkich pojedynczych utworów. Zmień frazę i spróbuj jeszcze raz.')
      }
    } catch {
      setTrackError('Szukajka YouTube chwilowo nie odpowiedziała.')
    } finally {
      setTrackLoading(false)
    }
  }

  function selectStation(station, options = {}) {
    if (currentStation?.id && station?.id && currentStation.id === station.id) {
      setRadioError('Już jesteś na tej stacji.')
      return
    }

    const plan = buildStationPlaybackCandidates(station, knownRadioStations)

    sessionReconnectCountRef.current = 0
    if (sessionReconnectTimerRef.current) { clearTimeout(sessionReconnectTimerRef.current); sessionReconnectTimerRef.current = null }
    setCurrentStation(station)
    setStationStreams(plan.entries)
    setStationStreamIndex(0)
    setPrimaryStationStreamCount(plan.primaryCount)

    setRadioError(options.message || '')
    setIsRadioPlaying(true)
    setIsRadioBuffering(true)
  }


  async function tryNextStationStream() {
    if (isSwitchingStationStream) {
      return
    }

    setIsSwitchingStationStream(true)
    setIsRadioBuffering(true)

    try {
      const primaryTotal = Math.max(1, primaryStationStreamCount || Math.min(3, stationStreams.length))
      if (stationStreamIndex < primaryTotal - 1) {
        setStationStreamIndex((previous) => previous + 1)
        const checkedNow = stationStreamIndex + 1
        const tryingIndex = stationStreamIndex + 2
        setRadioError(`Stream ${checkedNow}/${primaryTotal} nie działa. Próbuję ${tryingIndex}/${primaryTotal}...`)
        return
      }

      if (stationStreamIndex === primaryTotal - 1 && stationStreams.length > primaryTotal) {
        const nextEntry = stationStreams[primaryTotal]
        setStationStreamIndex(primaryTotal)
        setRadioError(`Sprawdziłem ${primaryTotal}/${primaryTotal}. Próbuję wariant ${nextEntry?.label || '128'}...`)
        return
      }

      if (stationStreamIndex >= primaryTotal && stationStreamIndex < stationStreams.length - 1) {
        const nextEntry = stationStreams[stationStreamIndex + 1]
        setStationStreamIndex((previous) => previous + 1)
        setRadioError(`Wariant ${currentRadioStreamEntry?.label || currentStation?.name || 'stacji'} nie działa. Próbuję ${nextEntry?.label || 'następny wariant'}...`)
        return
      }

      // Wszystkie streamy wyczerpane — zatrzymaj i wyczyść src
      if (audioRef.current) {
        audioRef.current.pause()
        audioRef.current.src = ''
        audioRef.current.load()
      }
      setIsRadioPlaying(false)
      setIsRadioBuffering(false)

      // Jeśli gość jest w sesji — automatycznie spróbuj ponownie po 5s (max 3 razy)
      if (inSession && !isHost && currentStation && sessionReconnectCountRef.current < 3) {
        sessionReconnectCountRef.current += 1
        setRadioError(`Połączenie przerwane, ponawiam za 5s... (${sessionReconnectCountRef.current}/3)`)
        if (sessionReconnectTimerRef.current) clearTimeout(sessionReconnectTimerRef.current)
        sessionReconnectTimerRef.current = setTimeout(() => {
          if (currentStation) selectStation(currentStation)
        }, 5000)
      } else {
        sessionReconnectCountRef.current = 0
        setRadioError(`Nie można połączyć z ${currentStation?.name || 'tą stacją'}. Spróbuj kliknąć stację ponownie lub wybierz inną.`)
      }
    } finally {
      setIsSwitchingStationStream(false)
    }
  }

  async function loadMyPlaylists() {
    setMyPlaylistsLoading(true)
    try {
      const result = await window.playerBridge?.youtubeGetPlaylists?.()
      setMyPlaylists(result?.playlists ?? [])
      if (result?.error === 'not_logged_in') setYtLoggedIn(false)
    } finally {
      setMyPlaylistsLoading(false)
    }
  }

  function selectTrack(track, autoplay = true, notify = false) {
    setCurrentTrack(track)
    setTrackError('')
    trackTimeRef.current = 0
    setTrackTime(0)
    setTrackDuration(track.seconds || 0)
    setIsTrackReady(false)
    setIsTrackPlaying(autoplay)
    if (notify && inSession) {
      notifyAction('trackChange', { id: track.id, title: track.title, url: track.url, author: track.author, seconds: track.seconds, thumbnail: track.thumbnail, position: 0, playing: autoplay })
    }
  }

  function handleRgPick(rgStation) {
    if (!checkPerm('canSkip') && !checkPerm('canAdd')) return
    selectStation(rgStation)
    if (inSession) notifyAction('stationChange', { id: rgStation.id, name: rgStation.name, url: rgStation.url, country: rgStation.country ?? '', countrycode: rgStation.countryCode ?? '', favicon: rgStation.favicon ?? '', tags: rgStation.tags ?? '', codec: rgStation.codec ?? '', bitrate: rgStation.bitrate ?? 0, lastSong: rgStation.lastSong ?? '' })
  }

  function handleStationNext() {
    if (!checkPerm('canSkip')) return
    if (visibleStations.length === 0) return
    const currentIndex = visibleStations.findIndex((station) => station.id === currentStation?.id)
    const safeIndex = currentIndex >= 0 ? currentIndex : 0
    const nextIndex = (safeIndex + 1) % visibleStations.length
    const station = visibleStations[nextIndex]
    selectStation(station)
    if (inSession) notifyAction('stationChange', { id: station.id, name: station.name, url: station.url, country: station.country ?? '', countrycode: station.countrycode ?? '', favicon: station.favicon ?? '', tags: station.tags ?? '', codec: station.codec ?? '', bitrate: station.bitrate ?? 0, lastSong: station.lastSong ?? '' })
  }

  function handleStationPrev() {
    if (!checkPerm('canSkip')) return
    if (visibleStations.length === 0) return
    const currentIndex = visibleStations.findIndex((station) => station.id === currentStation?.id)
    const safeIndex = currentIndex >= 0 ? currentIndex : 0
    const prevIndex = (safeIndex - 1 + visibleStations.length) % visibleStations.length
    const station = visibleStations[prevIndex]
    selectStation(station)
    if (inSession) notifyAction('stationChange', { id: station.id, name: station.name, url: station.url, country: station.country ?? '', countrycode: station.countrycode ?? '', favicon: station.favicon ?? '', tags: station.tags ?? '', codec: station.codec ?? '', bitrate: station.bitrate ?? 0, lastSong: station.lastSong ?? '' })
  }

  function pickRandomTrack() {
    if (!checkPerm('canAdd')) return
    if (visibleTracks.length === 0) return
    selectTrack(visibleTracks[Math.floor(Math.random() * visibleTracks.length)], true, true)
  }

  function handlePlayPause() {
    if (!checkPerm('canPlay')) return
    if (mode === 'radio') {
      if (!audioRef.current || !currentRadioStreamUrl) return
      if (isRadioPlaying) {
        audioRef.current.pause()
        setIsRadioPlaying(false)
        setIsRadioBuffering(false)
        if (inSession) notifyAction('playPause', { playing: false, mode: 'radio' })
        return
      }
      setIsRadioBuffering(true)
      audioRef.current.play().then(() => {
        setIsRadioPlaying(true)
        setIsRadioBuffering(false)
        if (inSession) notifyAction('playPause', { playing: true, mode: 'radio' })
      }).catch(() => {
        setIsRadioBuffering(false)
        tryNextStationStream()
      })
      return
    }

    if (!currentTrack?.url) {
      setTrackError('Najpierw wybierz utwór z listy.')
      return
    }

    const nextPlaying = !isTrackPlaying
    setIsTrackPlaying(nextPlaying)
    if (tvActiveDeviceRef.current && mode === 'player') {
      if (nextPlaying) window.playerBridge?.tvResume?.()
      else window.playerBridge?.tvPause?.()
    }
    if (inSession) notifyAction('playPause', { playing: nextPlaying, mode: 'player' })
  }

  async function loadMoreTracks(limit = 5) {
    if (!window.playerBridge?.searchYoutube) {
      return []
    }

    const baseQuery = (activeTrackQuery || activeGenre.seedQuery || '').trim()
    const querySuffixes = ['official audio', 'single', 'clean version', 'studio version', 'lyric video']
    const randomSuffix = querySuffixes[Math.floor(Math.random() * querySuffixes.length)]

    const currentIds = new Set([...allTracks, ...previousTracks].map((item) => item.id))
    const raw = await window.playerBridge.searchYoutube(`${baseQuery} ${randomSuffix}`)
    const fetched = filterPlayableTracks(raw)
    const nextBatch = spreadByAuthor(fetched.filter((item) => !currentIds.has(item.id))).slice(0, limit)

    if (nextBatch.length === 0) {
      return []
    }

    if (searchResults.length > 0) {
      setSearchResults((previous) => [...previous, ...nextBatch])
    } else {
      setCuratedTracks((previous) => [...previous, ...nextBatch])
    }

    return nextBatch
  }

  async function handleTrackNext(autoplay = isTrackPlaying) {
    if (!checkPerm('canSkip')) return

    // Kolejka sugestii — host (lub poza sesją) gra sugerowane w pierwszej kolejności
    const currentQueue = inSession ? sessionSuggestions : localQueueRef.current
    if (currentQueue.length > 0 && (isHost || !inSession)) {
      const next = currentQueue[0]
      if (inSession) {
        removeSuggestion(next.key)
      } else {
        localQueueRef.current = localQueueRef.current.slice(1)
        setLocalQueue(localQueueRef.current)
      }
      selectTrack(next, autoplay, true)
      return
    }

    if (visibleTracks.length === 0) {
      return
    }

    const currentIndex = visibleTracks.findIndex((item) => item.id === currentTrack?.id)
    const safeIndex = currentIndex >= 0 ? currentIndex : 0

    if (currentTrack) {
      setPreviousTracks((previous) => dedupeById([currentTrack, ...previous]).slice(0, 5))
    }

    if (safeIndex < visibleTracks.length - 1) {
      const nextIndex = safeIndex + 1
      selectTrack(visibleTracks[nextIndex], autoplay, true)
      return
    }

    setLoadingMoreTracks(true)
    try {
      const appended = await loadMoreTracks(20)

      if (appended.length > 0) {
        selectTrack(appended[0], autoplay, true)
      } else {
        setTrackError('Brak kolejnych utworów dla tej frazy. Spróbuj innej wyszukiwarki.')
      }
    } catch {
      setTrackError('Nie udało się pobrać kolejnych utworów.')
    } finally {
      setLoadingMoreTracks(false)
    }
  }

  function handleTrackPrevious(autoplay = isTrackPlaying) {
    if (!checkPerm('canSkip')) return
    if (visibleTracks.length === 0 && previousTracks.length === 0) {
      return
    }

    const currentIndex = visibleTracks.findIndex((item) => item.id === currentTrack?.id)

    if (currentIndex > 0) {
      selectTrack(visibleTracks[currentIndex - 1], autoplay, true)
      return
    }

    if (previousTracks.length > 0) {
      const [prevTrack, ...rest] = previousTracks
      setPreviousTracks(rest)
      selectTrack(prevTrack, autoplay, true)
    }
  }

  function toggleFavorite() {
    if (!activeItem) {
      return
    }

    const entry = buildFavoriteEntry(mode, activeItem, genreId)

    setFavorites((previous) =>
      previous.some((item) => item.key === entry.key)
        ? previous.filter((item) => item.key !== entry.key)
        : [entry, ...previous],
    )
  }

  function handleSeekTrack(event) {
    const nextTime = Number(event.target.value)
    seekValueRef.current = nextTime
    // Aktualizuj wizual bezpośrednio przez DOM — zero re-renderów podczas przeciągania
    const dur = Math.max(trackDuration || currentTrack?.seconds || 0, 1)
    const pct = `${Math.min(100, (nextTime / dur) * 100).toFixed(3)}%`
    seekFillRef.current?.style.setProperty('--pct', pct)
    seekThumbRef.current?.style.setProperty('--pct', pct)
    if (seekTimeDisplayRef.current) seekTimeDisplayRef.current.textContent = formatSeconds(nextTime)
  }

  function handleSeekCommit() {
    if (!checkPerm('canPlay')) { isSeekingRef.current = false; setIsSeeking(false); seekValueRef.current = null; return }
    const nextTime = seekValueRef.current
    isSeekingRef.current = false
    setIsSeeking(false)
    if (nextTime === null) return
    seekValueRef.current = null
    trackTimeRef.current = nextTime
    setTrackTime(nextTime)
    setDiscordTrackSyncNonce((value) => value + 1)
    if (playerRef.current) playerRef.current.currentTime = nextTime
    if (tvActiveDeviceRef.current && mode === 'player') {
      window.playerBridge?.tvSeek?.({ currentTime: nextTime })
    }
    if (isHost) {
      syncPositionNow(nextTime)
    } else if (inSession) {
      notifyAction('seek', { position: nextTime })
    }
  }

  function handleVolumeChange(event) {
    const nextValue = Number.isFinite(Number(event.target.value))
      ? Math.min(100, Math.max(0, Math.round(Number(event.target.value)))) : 0
    pendingVolumeRef.current = nextValue
    // Aktualizuj wizual i audio bezpośrednio — bez re-renderu
    const pct = `${nextValue}%`
    volumeFillRef.current?.style.setProperty('--pct', pct)
    volumeThumbRef.current?.style.setProperty('--pct', pct)
    if (volumeLabelRef.current) volumeLabelRef.current.textContent = `${nextValue}%`
    const eff = toEffectiveVolume(nextValue, 'log')
    if (audioRef.current) audioRef.current.volume = radioGainNodeRef.current ? 1 : eff
    if (radioGainNodeRef.current && radioAudioContextRef.current) {
      const now = radioAudioContextRef.current.currentTime
      radioGainNodeRef.current.gain.cancelScheduledValues(now)
      radioGainNodeRef.current.gain.setTargetAtTime(eff, now, 0.05)
    }
    if (tvVideoRef.current) tvVideoRef.current.volume = eff
  }

  function handleVolumeCommit() {
    if (pendingVolumeRef.current !== null) {
      setVolumePercent(pendingVolumeRef.current)
      pendingVolumeRef.current = null
    }
  }

  const sendSysMsgRef = useRef(null)

  const {
    sessionCode,
    isHost,
    listenerCount,
    listeners: sessionListeners,
    myPermissions,
    sessionError: togetherError,
    sessionLoading: togetherLoading,
    inSession,
    suggestions: sessionSuggestions,
    createSession,
    joinSession,
    leaveSession,
    suggestTrack,
    removeSuggestion,
    syncPositionNow,
    syncTvPositionNow,
    updatePermission,
    setModerator,
    notifyAction,
    chatMessages,
    sendChatMessage,
    sendSystemMessage,
    clearChat,
    chatMuted,
    hostNick,
    deleteChatMsg,
    muteChatUser,
    blockChatUser,
    unblockChatUser,
  } = useListenTogether({
    mode,
    currentStation,
    isRadioPlaying,
    currentTrack,
    trackTimeRef,
    isTrackPlaying,
    tvSubMode,
    tvYoutubeUrl,
    tvYtCurrentTime,
    tvYtPlaying,
    nickname: myNickname,
    onRemoteStationChange: (stationData) => {
      if (!stationData?.id) return
      selectStation(stationData)
    },
    onRemoteTrackChange: (trackData) => {
      setCurrentTrack(trackData)
      setIsTrackReady(false)
      trackTimeRef.current = trackData.position ?? 0
      setTrackTime(trackData.position ?? 0)
      setDiscordTrackSyncNonce((value) => value + 1)
      setIsTrackPlaying(trackData.playing ?? true)
      pendingRemoteSeekRef.current = trackData.position > 0 ? trackData.position : null
    },
    onRemoteSeek: (time) => {
      pendingRemoteSeekRef.current = time
      trackTimeRef.current = time
      if (!playerRef.current) return
      playerRef.current.currentTime = time
      setTrackTime(time)
      setDiscordTrackSyncNonce((value) => value + 1)
    },
    onRemotePlayPause: (playing, audioMode) => {
      if (audioMode === 'radio') {
        if (!playing) {
          audioRef.current?.pause()
          setIsRadioPlaying(false)
          setIsRadioBuffering(false)
        } else if (audioRef.current) {
          setIsRadioBuffering(true)
          audioRef.current.play().then(() => { setIsRadioPlaying(true); setIsRadioBuffering(false) }).catch(() => setIsRadioBuffering(false))
        }
      } else {
        setIsTrackPlaying(playing)
      }
    },
    onRemoteModeChange: (nextMode) => {
      updateMode(nextMode, true)
    },
    onRemoteTvStateChange: (tvData) => {
      if (!tvData) return
      const nextSubMode = tvData.subMode ?? 'channels'
      setTvSubMode(nextSubMode)
      if (nextSubMode === 'youtube') {
        const nextUrl = tvData.youtubeUrl ?? ''
        setTvYoutubeInput(nextUrl)
        setTvYoutubeUrl(nextUrl)
        setTvPlayerError(false)
      }
    },
    onRemoteTvSeek: (position) => {
      if (!Number.isFinite(Number(position))) return
      const pos = Math.max(0, Number(position))
      setTvYtCurrentTime(pos)
      tvYtIframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ event: 'command', func: 'seekTo', args: [pos, true] }),
        'https://www.youtube-nocookie.com'
      )
    },
    onRemoteTvPlayPause: (playing) => {
      setTvYtPlaying(!!playing)
      const iframe = tvYtIframeRef.current
      if (!iframe) return
      const func = playing ? 'playVideo' : 'pauseVideo'
      iframe.contentWindow?.postMessage(
        JSON.stringify({ event: 'command', func, args: '' }),
        'https://www.youtube-nocookie.com'
      )
    },
    onActionNotification: (nick, type, payload) => {
      const sysVerb = {
        playPause: payload.playing
          ? `▶ ${nick} wznowił ${payload.mode === 'radio' ? 'radio' : 'odtwarzanie'}`
          : `⏸ ${nick} wstrzymał ${payload.mode === 'radio' ? 'radio' : 'odtwarzanie'}`,
        trackChange: `🎵 ${nick} włączył: ${payload.title ?? ''}`,
        modeChange: `🔄 ${nick} przełączył na ${payload.mode === 'radio' ? 'Radio' : payload.mode === 'player' ? 'Player' : 'TV'}`,
        stationChange: `📻 ${nick} zmienił stację: ${payload.name ?? ''}`,
        tvStateChange: `📺 ${nick} uruchomił YouTube w TV`,
        tvPlayPause: payload.playing ? `▶ ${nick} wznowił TV` : `⏸ ${nick} wstrzymał TV`,
        tvSeek: `⏩ ${nick} przewinął TV`,
      }
      const text = sysVerb[type]
      if (text) sendSysMsgRef.current?.(text)
      showSessionToast(text?.replace(/^[^ ]+ /, '') ?? `${nick} wykonał akcję`)
    },
  })

  // Zawsze aktualny ref do sendSystemMessage (używany w onActionNotification przed inicjalizacją)
  sendSysMsgRef.current = sendSystemMessage

  const handleItemSelect = useCallback((item) => {
    if (mode === 'radio') {
      if (!checkPerm('canSkip') && !checkPerm('canAdd')) return
      selectStation(item)
      if (inSession) notifyAction('stationChange', { id: item.id ?? '', name: item.name ?? '', url: item.url ?? '', country: item.country ?? '', countrycode: item.countrycode ?? '', favicon: item.favicon ?? '', tags: item.tags ?? '', codec: item.codec ?? '', bitrate: item.bitrate ?? 0, lastSong: item.lastSong ?? '' })
      return
    }
    if (!checkPerm('canAdd')) return
    selectTrack(item, true, true)
  }, [mode, checkPerm, selectStation, selectTrack, inSession, notifyAction])

  const handleItemSuggest = useCallback((e, item) => {
    e.stopPropagation()
    if (!suggestedIds.has(item.id)) handleSuggest(item)
  }, [suggestedIds, handleSuggest])

  // Reset po zakończeniu sesji
  useEffect(() => {
    if (!inSession) {
      setSuggestedIds(new Set())
      setChatUnread(0)
      setLibraryView((v) => (v === 'chat') ? 'all' : v)
    }
  }, [inSession])

  // Kolejka: w sesji używamy Firebase (sessionSuggestions), poza sesją — lokalną
  const activeQueue = inSession ? sessionSuggestions : localQueue
  localQueueRef.current = localQueue

  function addToQueue(item) {
    if (inSession) {
      suggestTrack(item)
    } else {
      const entry = { ...item, key: `local-${Date.now()}-${Math.random()}` }
      localQueueRef.current = [...localQueueRef.current, entry]
      setLocalQueue(localQueueRef.current)
    }
  }

  function removeFromQueue(key) {
    if (inSession) {
      removeSuggestion(key)
    } else {
      localQueueRef.current = localQueueRef.current.filter((i) => i.key !== key)
      setLocalQueue(localQueueRef.current)
    }
  }

  function shiftQueue() {
    if (inSession) {
      if (sessionSuggestions.length > 0) removeSuggestion(sessionSuggestions[0].key)
    } else {
      localQueueRef.current = localQueueRef.current.slice(1)
      setLocalQueue(localQueueRef.current)
    }
  }

  // Monopoly: auto-otwórz dla klienta gdy host zacznie grę
  const monopolyEndedRef = useRef(false)
  useEffect(() => {
    if (!sessionCode) {
      monopolyAutoOpenedRef.current = false
      monopolyEndedRef.current = false
      return
    }
    monopolyEndedRef.current = false
    const gRef = ref(db, `sessions/${sessionCode}/monopoly`)
    const unsub = onValue(gRef, (snap) => {
      const data = snap.val()
      // Auto-open for color_pick AND playing — once per session
      const shouldOpen = (data?.state === 'color_pick' || data?.state === 'playing') && !monopolyEndedRef.current
      if (shouldOpen && !monopolyAutoOpenedRef.current) {
        monopolyAutoOpenedRef.current = true
        const players = data.playerOrder || []
        setMonopolyPlayers(players)
        setGameState(data.state === 'playing' ? 'playing' : 'waiting')
        setMonopolyOpen(true)
      }
      // If already open and state transitions to playing, update local gameState
      if (data?.state === 'playing' && monopolyAutoOpenedRef.current) {
        setGameState('playing')
      }
      if (data?.state === 'ended' && !monopolyEndedRef.current) {
        monopolyEndedRef.current = true  // prevent any further auto-open
        // Auto-close after 6s, then remove the Firebase node (host only handled inside game)
        setTimeout(() => {
          setMonopolyOpen(false)
          setGameState('waiting')
          monopolyAutoOpenedRef.current = false
        }, 6000)
      }
      if (!data) {
        monopolyAutoOpenedRef.current = false
        monopolyEndedRef.current = false
        setGameState('waiting')
      }
    })
    return () => unsub()
  }, [sessionCode]) // eslint-disable-line react-hooks/exhaustive-deps

  // Podobne: odśwież gdy kolejka urośnie o 3 elementy
  useEffect(() => {
    if (activeQueue.length === 0) return
    if (activeQueue.length - lastSimilarQueueLengthRef.current >= 3) {
      lastSimilarQueueLengthRef.current = activeQueue.length
      setRefreshSimilarTrigger((n) => n + 1)
    }
  }, [activeQueue.length])

  // System messages dla dołączenia/wyjścia słuchaczy (tylko host wysyła)
  const prevListenersRef = useRef([])
  useEffect(() => {
    if (!inSession) { prevListenersRef.current = []; return }
    const prev = prevListenersRef.current
    const curr = sessionListeners
    if (isHost) {
      curr.forEach(l => {
        if (!prev.find(p => p.key === l.key))
          sendSystemMessage(`👤 ${l.nickname} dołączył do sesji`)
      })
      prev.forEach(l => {
        if (!curr.find(c => c.key === l.key))
          sendSystemMessage(`👤 ${l.nickname} opuścił sesję`)
      })
    }
    prevListenersRef.current = curr
  }, [sessionListeners]) // eslint-disable-line react-hooks/exhaustive-deps

  // Widoczność wiadomości systemowych (localStorage)
  const [showSystemMsgs, setShowSystemMsgs] = useState(
    () => localStorage.getItem('chat-show-sys') !== 'false'
  )

  // Chat — tick co sekundę gdy ktoś jest wyciszony (countdown)
  const [chatTick, setChatTick] = useState(0)
  useEffect(() => {
    const hasTimed = Object.values(chatMuted).some(m => !m.blocked && m.until && m.until > Date.now())
    if (!hasTimed) return
    const id = setInterval(() => setChatTick(t => t + 1), 1000)
    return () => clearInterval(id)
  }, [chatMuted])

  // Chat — auto-scroll i licznik nieprzeczytanych (ref zapobiega fałszywemu resetowi)
  const lastSeenChatCountRef = useRef(0)
  const lastSoundedChatCountRef = useRef(0)
  const myNicknameRef = useRef(myNickname)
  useEffect(() => { myNicknameRef.current = myNickname }, [myNickname])

  useEffect(() => {
    if (libraryView === 'chat') {
      lastSeenChatCountRef.current = chatMessages.length
      lastSoundedChatCountRef.current = chatMessages.length
      setChatUnread(0)
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    } else {
      setChatUnread(Math.max(0, chatMessages.length - lastSeenChatCountRef.current))
      if (chatMessages.length > lastSoundedChatCountRef.current) {
        const last = chatMessages[chatMessages.length - 1]
        if (last && !last.system && last.nick !== myNicknameRef.current) soundChatMsg()
        lastSoundedChatCountRef.current = chatMessages.length
      }
    }
  }, [chatMessages]) // eslint-disable-line react-hooks/exhaustive-deps

  // Reset unread gdy otworzysz chat
  useEffect(() => {
    if (libraryView === 'chat') {
      lastSeenChatCountRef.current = chatMessages.length
      lastSoundedChatCountRef.current = chatMessages.length
      setChatUnread(0)
      setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'instant' }), 50)
    }
  }, [libraryView]) // eslint-disable-line react-hooks/exhaustive-deps

  // Zakładka Podobne — ładuj rekomendacje lokalnie
  // Odświeża się tylko przy: kliknięciu zakładki LUB gdy kolejka urośnie o 3 (refreshSimilarTrigger)
  useEffect(() => {
    if (libraryView !== 'similar') return
    let cancelled = false
    setSimilarLoading(true)
    async function load() {
      try {
        if (mode === 'player') {
          const queue = localQueueRef.current
          const track = currentTrack
          // Bazuj na kolejce jeśli ma elementy, inaczej na aktualnym utworze
          const sourceItems = queue.length > 0 ? queue : (track ? [track] : [])
          if (sourceItems.length === 0) { if (!cancelled) setSimilarLoading(false); return }
          const queueIds = new Set(queue.map((i) => i.id))
          const allAuthors = [...new Set(sourceItems.map((i) => i.author).filter(Boolean))].slice(0, 3)
          const queries = [
            ...allAuthors.map((a) => `${a} best songs`),
            allAuthors[0] ? `artists like ${allAuthors[0]}` : null,
            track?.title ? `${track.title} similar` : null,
          ].filter(Boolean).slice(0, 3)
          const allResults = await Promise.all(
            queries.map((q) => window.playerBridge.searchYoutube(q).catch(() => []))
          )
          const seen = new Set([...(track ? [track.id] : []), ...queueIds])
          const merged = []
          for (const batch of allResults) {
            for (const t of (Array.isArray(batch) ? batch : [])) {
              if (!seen.has(t.id)) { seen.add(t.id); merged.push(t) }
            }
          }
          if (!cancelled) setSimilarItems(merged.slice(0, 30))
        } else if (mode === 'radio' && currentStation) {
          const tags = (currentStation.tags || '').split(',').map((t) => t.trim().toLowerCase()).filter(Boolean)
          if (tags.length === 0) {
            if (!cancelled) setSimilarItems([])
          } else {
            const allKnown = knownRadioStations.length > 0 ? knownRadioStations : stations
            const similar = allKnown
              .filter((s) => {
                if (s.id === currentStation.id) return false
                const sTags = (s.tags || '').split(',').map((t) => t.trim().toLowerCase())
                return tags.some((tag) => sTags.includes(tag))
              })
              .slice(0, 40)
            if (!cancelled) setSimilarItems(similar)
          }
        }
      } finally {
        if (!cancelled) setSimilarLoading(false)
      }
    }
    load()
    return () => { cancelled = true }
  }, [libraryView, refreshSimilarTrigger]) // eslint-disable-line react-hooks/exhaustive-deps

  // Pokaż modal gdy sesja zakończona z błędem
  useEffect(() => {
    if (togetherError) {
      soundSessionEnd()
      setSessionEndedMsg(togetherError)
    }
  }, [togetherError])

  // Dźwięk zmiany trybu
  const prevModeRef = useRef(null)
  useEffect(() => {
    if (prevModeRef.current === null) { prevModeRef.current = mode; return }
    if (mode === prevModeRef.current) return
    prevModeRef.current = mode
    if (mode === 'radio') soundSwitchRadio()
    else if (mode === 'player') soundSwitchPlayer()
  }, [mode])

  // Dźwięk dołączenia/wyjścia z sesji (tylko gdy w sesji)
  const prevListenerCountRef = useRef(null)
  useEffect(() => {
    if (!inSession) { prevListenerCountRef.current = null; return }
    if (prevListenerCountRef.current === null) { prevListenerCountRef.current = listenerCount; return }
    if (listenerCount > prevListenerCountRef.current) soundJoin()
    else if (listenerCount < prevListenerCountRef.current) soundLeave()
    prevListenerCountRef.current = listenerCount
  }, [listenerCount, inSession])

  // Dźwięk gdy dostaniemy nowe uprawnienie (gość)
  const prevPermsRef = useRef(null)
  useEffect(() => {
    if (!inSession || isHost) { prevPermsRef.current = null; return }
    const prev = prevPermsRef.current
    const curr = myPermissions
    if (prev !== null) {
      const gained = (!prev.canPlay && curr.canPlay) || (!prev.canSkip && curr.canSkip) || (!prev.canAdd && curr.canAdd)
      if (gained) soundPermission()
    }
    prevPermsRef.current = { ...curr }
  }, [myPermissions, inSession, isHost])

  // Dźwięk zatrzymania radia
  const prevRadioPlayingRef = useRef(null)
  useEffect(() => {
    if (prevRadioPlayingRef.current === null) { prevRadioPlayingRef.current = isRadioPlaying; return }
    if (prevRadioPlayingRef.current === true && isRadioPlaying === false) soundStop()
    prevRadioPlayingRef.current = isRadioPlaying
  }, [isRadioPlaying])

  // Dźwięk zatrzymania playera
  const prevTrackPlayingRef = useRef(null)
  useEffect(() => {
    if (prevTrackPlayingRef.current === null) { prevTrackPlayingRef.current = isTrackPlaying; return }
    if (prevTrackPlayingRef.current === true && isTrackPlaying === false) soundStop()
    prevTrackPlayingRef.current = isTrackPlaying
  }, [isTrackPlaying])

  function handleChatCommand(raw) {
    const parts = raw.trim().split(/\s+/)
    const cmd = parts[0].toLowerCase()
    const args = parts.slice(1)
    const noPerms = () => showSessionToast('Brak uprawnień do tej komendy.')
    const hostOnly = () => showSessionToast('Tylko host może użyć tej komendy.')
    const isMod = isHost || (myPermissions.canPlay && myPermissions.canSkip && myPermissions.canAdd)

    switch (cmd) {
      case '/clear':
        if (!isHost) return hostOnly()
        clearChat()
        sendSystemMessage(`🗑️ ${myNickname} wyczyszcił czat`)
        return
      case '/next':
        if (!checkPerm('canSkip')) return noPerms()
        if (mode === 'radio') handleStationNext()
        else handleTrackNext(true)
        return
      case '/stop':
        if (!checkPerm('canPlay')) return noPerms()
        if (mode === 'radio') {
          audioRef.current?.pause()
          setIsRadioPlaying(false)
        } else {
          setIsTrackPlaying(false)
          if (inSession) notifyAction('playPause', { playing: false, mode: 'player' })
        }
        return
      case '/pause':
        if (!checkPerm('canPlay')) return noPerms()
        if (mode === 'radio') {
          audioRef.current?.pause()
          setIsRadioPlaying(false)
        } else {
          setIsTrackPlaying(false)
          if (inSession) notifyAction('playPause', { playing: false, mode: 'player' })
        }
        return
      case '/play':
        if (!checkPerm('canPlay')) return noPerms()
        if (mode === 'player') {
          setIsTrackPlaying(true)
          if (inSession) notifyAction('playPause', { playing: true, mode: 'player' })
        }
        return
      case '/mute': {
        if (!isHost) return hostOnly()
        const nick = args[0]
        const secs = parseInt(args[1]) || 30
        if (!nick) return showSessionToast('Użycie: /mute [nick] [sekundy]')
        muteChatUser(nick, secs)
        sendSystemMessage(`🔇 ${nick} został wyciszony na ${secs}s`)
        return
      }
      case '/unmute': {
        if (!isHost) return hostOnly()
        const nick = args[0]
        if (!nick) return showSessionToast('Użycie: /unmute [nick]')
        unblockChatUser(nick)
        sendSystemMessage(`🔊 ${nick} został odciszony`)
        return
      }
      case '/me': {
        if (!isMod) return noPerms()
        const text = args.join(' ')
        if (!text) return
        sendChatMessage(text, true)
        return
      }
      case '/msg': {
        const target = args[0]
        const text = args.slice(1).join(' ')
        if (!target || !text) return showSessionToast('Użycie: /msg [nick] [wiadomość]')
        sendChatMessage(text, false, target)
        return
      }
      case '/r': {
        const text = args.join(' ')
        if (!text) return showSessionToast('Użycie: /r [wiadomość]')
        if (!lastPmSenderRef.current) return showSessionToast('Brak ostatniego PM do odpowiedzi.')
        sendChatMessage(text, false, lastPmSenderRef.current)
        return
      }
      case '/vol': {
        const v = parseInt(args[0])
        if (isNaN(v) || v < 0 || v > 100) return showSessionToast('Użycie: /vol [0-100]')
        setVolumePercent(v)
        showSessionToast(`🔊 Głośność: ${v}%`)
        return
      }
      case '/queue':
        showSessionToast(`Kolejka: ${activeQueue.length} ${activeQueue.length === 1 ? 'utwór' : 'utworów'}`)
        return
      case '/sys':
        setShowSystemMsgs(v => {
          const next = !v
          localStorage.setItem('chat-show-sys', String(next))
          showSessionToast(next ? '✅ Wiadomości systemowe włączone' : '🚫 Wiadomości systemowe wyłączone')
          return next
        })
        return
      case '/help':
        showSessionToast('/clear /next /stop /pause /play /mute /unmute /me /msg /r /vol /queue /sys')
        return
      default:
        showSessionToast(`Nieznana komenda: ${cmd}. Wpisz /help po listę.`)
    }
  }

  const devSnapshot = useMemo(() => {
    if (!devPanelOpen) return null
    return {
      mode,
      tvSubMode,
      libraryView,
      volumePercent,
      isTrackPlaying,
      isTrackReady,
      trackTime: Number(trackTime || 0).toFixed(1),
      trackDuration: Number(trackDuration || 0).toFixed(1),
      isRadioPlaying,
      isRadioBuffering,
      isSwitchingStationStream,
      currentTvChannel: currentTvChannel?.name || '',
      tvIsPlaying,
      tvPlayerError,
      tvExpandMode,
      tvChannelsCount: tvChannels.length,
      currentTrack: currentTrack?.title || '',
      currentStation: currentStation?.name || '',
      visibleTracksCount: visibleTracks.length,
      visibleStationsCount: filteredStations.length,
      queueLength: activeQueue.length,
      inSession,
      isHost,
      trackError,
      radioError,
    }
  }, [
    devPanelOpen,
    mode,
    tvSubMode,
    libraryView,
    volumePercent,
    isTrackPlaying,
    isTrackReady,
    trackTime,
    trackDuration,
    isRadioPlaying,
    isRadioBuffering,
    isSwitchingStationStream,
    currentTvChannel?.name,
    tvIsPlaying,
    tvPlayerError,
    tvExpandMode,
    tvChannels.length,
    currentTrack?.title,
    currentStation?.name,
    visibleTracks.length,
    filteredStations.length,
    activeQueue.length,
    inSession,
    isHost,
    trackError,
    radioError,
  ])

  return (
    <>
    <TvCastPanel
      isOpen={tvCastOpen}
      onClose={() => setTvCastOpen(false)}
      currentStation={currentStation}
      currentStreamUrl={currentRadioStreamUrl}
      radioNowPlaying={radioNowPlaying}
      tvActiveDevice={tvActiveDevice}
      mode={mode}
      currentTrack={currentTrack}
      isPlaying={mode === 'radio' ? isRadioPlaying : isTrackPlaying}
      onPlayPause={() => handlePlayPause()}
      onPrev={() => mode === 'radio' ? handleStationPrev() : handleTrackPrevious(isTrackPlaying)}
      onNext={() => mode === 'radio' ? handleStationNext() : handleTrackNext(true)}
      onCastSuccess={(device) => {
        tvActiveDeviceRef.current = device
        tvLastCastKeyRef.current  = `${currentRadioStreamUrl}|${currentStation?.id ?? ''}`
        setTvActiveDevice(device)
      }}
      onCastStop={() => {
        tvActiveDeviceRef.current = null
        tvLastCastKeyRef.current  = ''
        setTvActiveDevice(null)
      }}
    />
    {devPanelOpen && (
      <DevDiagnosticsOverlay
        snapshot={devSnapshot}
        getFps={() => fpsRef.current}
        onClose={() => setDevPanelOpen(false)}
      />
    )}
    {splashVisible && (
      <div className={`splash-screen${splashFading ? ' fading' : ''}`}>
        <div className="splash-inner">
          <h1 className="splash-title">Music App</h1>
          <p className="splash-sub">by MrPerru</p>
        </div>
      </div>
    )}
    <main className={`app-shell${mode === 'tv' && tvExpandMode !== 'normal' ? ' tv-yt-expanded' : ''}`}>
      <audio
        ref={audioRef}
        crossOrigin="anonymous"
        onPause={() => {
          setIsRadioPlaying(false)
          setIsRadioBuffering(false)
        }}
        onWaiting={() => {
          if (mode === 'radio') {
            setIsRadioBuffering(true)
          }
        }}
        onCanPlay={() => {
          if (mode === 'radio') {
            setIsRadioBuffering(false)
          }
        }}
        onPlay={() => {
          setIsRadioPlaying(true)
          setIsRadioBuffering(false)
        }}
        onError={() => {
          setIsRadioBuffering(false)
          if (mode === 'radio' && isRadioPlaying) {
            tryNextStationStream()
          }
        }}
      />

      {/* Single player */}
      {mode === 'player' && (
        <ReactPlayer
          key="main-player"
          ref={playerRef}
          src={trackStreamUrl || null}
          playing={isTrackPlaying && !!trackStreamUrl}
          controls={false}
          width="1px" height="1px"
          volume={effectiveVolume}
          muted={volumePercent === 0 || !!tvActiveDevice}
          playsInline
          style={{ position: 'absolute', opacity: 0, pointerEvents: 'none' }}
          config={{ youtube: { playerVars: { controls: 0, rel: 0, modestbranding: 1, playsinline: 1 } } }}
          onReady={() => {
            setIsTrackReady(true); setTrackError('')
            if (pendingRemoteSeekRef.current !== null) {
              const t = pendingRemoteSeekRef.current; pendingRemoteSeekRef.current = null
              trackTimeRef.current = t
              if (playerRef.current) playerRef.current.currentTime = t; setTrackTime(t)
              setDiscordTrackSyncNonce((value) => value + 1)
            }
          }}
          onProgress={({ loaded }) => {
            seekBufferRef.current?.style.setProperty('--buf', `${(loaded * 100).toFixed(2)}%`)
          }}
          onPlay={() => setIsTrackPlaying(true)}
          onPause={() => {/* YouTube odpala onPause przy bufferowaniu — ignoruj */}}
          onDurationChange={(d) => setTrackDuration(Number(d) || 0)}
          onEnded={() => handleTrackNext(true)}
          onError={async () => {
            const originalUrl = String(currentTrack?.url || '').trim()
            if (isValidYoutubeUrl(originalUrl) && trackStreamUrl === originalUrl) {
              try {
                const resolved = await window.playerBridge?.getAudioUrl?.(originalUrl)
                if (resolved && String(resolved) !== originalUrl) {
                  setTrackStreamUrl(String(resolved))
                  setTrackError('')
                  return
                }
              } catch {}
            }
            if (isValidYoutubeUrl(originalUrl) && trackStreamUrl && trackStreamUrl !== originalUrl) {
              setTrackStreamUrl(originalUrl)
              setTrackError('')
              return
            }
            setIsTrackPlaying(false)
            const ok = await window.playerBridge?.youtubeCheckLogin?.()
            if (!ok) setTrackError('__yt_login__')
            else setTrackError('Ten utwór nie daje się odtworzyć (prywatny lub usunięty). Wybierz inny.')
          }}
        />
      )}

      {/* Tło aplikacji — orby reagujące na muzykę */}
      <canvas
        ref={bgCanvasRef}
        style={{ position: 'fixed', inset: 0, width: '100%', height: '100%', zIndex: -1, pointerEvents: 'none' }}
      />

      <header className="topbar">
        {/* Custom titlebar buttons */}
        <div className="win-controls">
          <button className={`win-btn win-settings${showSizePanel ? ' active' : ''}`} onClick={() => setShowSizePanel(v => !v)} title="Rozmiar okna">
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
              <circle cx="6" cy="6" r="2"/>
              <path d="M6 1v1.5M6 9.5V11M1 6h1.5M9.5 6H11M2.5 2.5l1 1M8.5 8.5l1 1M9.5 2.5l-1 1M3.5 8.5l-1 1"/>
            </svg>
          </button>
          <div className="win-controls-sep"/>
          <button className="win-btn win-min" onClick={() => window.playerBridge?.minimizeWindow()} title="Minimalizuj">
            <svg width="10" height="1" viewBox="0 0 10 1"><rect width="10" height="1.5" rx="0.75" fill="currentColor"/></svg>
          </button>
          <button className="win-btn win-close" onClick={() => window.playerBridge?.closeWindow()} title="Zamknij">
            <svg width="10" height="10" viewBox="0 0 10 10"><line x1="1" y1="1" x2="9" y2="9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/><line x1="9" y1="1" x2="1" y2="9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>
          </button>
        </div>
        <div className="mode-notch">
          <div className="segmented-control notch">
            <button className={mode === 'radio' ? 'active' : ''} onClick={() => updateMode('radio')}>
              Radio
            </button>
            <button className={mode === 'player' ? 'active' : ''} onClick={() => updateMode('player')}>
              Player
            </button>
            <button className={mode === 'tv' ? 'active' : ''} onClick={() => updateMode('tv')}>
              TV
            </button>
          </div>
        </div>

        <div className="topbar-main">
          <p className="eyebrow">Jeden player, dwa tryby,powered by MrPerru </p>
          <h1>{mode === 'radio' ? 'Radio' : mode === 'player' ? 'Player' : 'TV'}</h1>
        </div>

        <div className="topbar-metrics">
          <span>{favorites.length} ulubionych</span>
          <span>{mode === 'radio' ? 'Radio online' : mode === 'player' ? 'Audio z YouTube' : 'IPTV & YouTube'}</span>
          <button
            className={`together-btn${inSession ? ' active' : ''}`}
            onClick={() => setSessionModalOpen(v => !v)}
            title="Słuchaj razem"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z"/></svg>
            {inSession && <span className="together-count">{listenerCount}</span>}
          </button>
          {mode === 'player' && (
            <button
              className={`together-btn${lyricsVisible ? ' active' : ''}`}
              onClick={() => setLyricsVisible(v => !v)}
              title="Tekst piosenki"
            >🎤</button>
          )}
          {inSession && (
            <button
              className={`together-btn game-btn${gameState === 'playing' ? ' active' : ''}`}
              onClick={() => gameState === 'playing' ? setMonopolyOpen(true) : setGameLobbyOpen(v => !v)}
              title="Monopoly"
            >🎲</button>
          )}
          {window.playerBridge && (
            <button
              className={`together-btn${tvActiveDevice ? ' casting' : tvCastOpen ? ' active' : ''}`}
              onClick={() => setTvCastOpen(v => !v)}
              title={tvActiveDevice ? `Na żywo: ${tvActiveDevice.name}` : 'Otwórz Radio na TV'}
            >ᯤ{tvActiveDevice && <span className="together-count casting-dot">●</span>}</button>
          )}
        </div>
      </header>


      <section className="content-grid">
        <article className="stage-card">
          <div className="stage-header" style={{ display: mode === 'tv' ? 'none' : '' }}>
            <div className="stage-main">
              <div className="cover-badge">
                <img
                  src={playerArt}
                  alt=""
                  onError={(event) => withFallbackArt(event, mode === 'radio' ? currentStation?.name : currentTrack?.title, mode)}
                />
                <span className="flag-badge">{playerFlag}</span>
              </div>

              <div>
                <p className="stage-label">Teraz leci</p>
                {shouldScrollTitle ? (
                  <div className="title-marquee">
                    <div className="title-track">
                      <span>{currentTitle}</span>
                      <span>{currentTitle}</span>
                    </div>
                  </div>
                ) : (
                  <p className="title-single-text">{currentTitle}</p>
                )}
                {mode === 'radio' && currentStation && (
                  <div className="radio-track-timeline">
                    <p key={radioNowPlaying} className="stage-nowplaying"
                      title={radioNowPlaying ? 'Kliknij aby skopiować' : undefined}
                      style={radioNowPlaying ? { cursor: 'pointer' } : undefined}
                      onClick={() => {
                        if (!radioNowPlaying) return
                        navigator.clipboard?.writeText(radioNowPlaying)
                        showSessionToast('📋 Skopiowano: ' + radioNowPlaying)
                      }}
                    >
                      {radioNowPlaying ? (
                        <>
                          Teraz gra: {radioNowPlaying}
                          {radioNowPlayingAt && (
                            <span className="nowplaying-time">
                              ({radioNowPlayingAt.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })})
                            </span>
                          )}
                        </>
                      ) : 'Teraz gra: brak metadanych od stacji'}
                    </p>
                    <p className={`radio-track-prev${radioPlayHistory.length === 0 ? ' radio-track-prev--empty' : ''}`}
                      title={radioPlayHistory.length > 0 ? 'Kliknij aby skopiować' : undefined}
                      style={radioPlayHistory.length > 0 ? { cursor: 'pointer' } : undefined}
                      onClick={() => {
                        if (!radioPlayHistory[0]) return
                        navigator.clipboard?.writeText(radioPlayHistory[0])
                        showSessionToast('📋 Skopiowano: ' + radioPlayHistory[0])
                      }}
                    >
                      <span className="radio-track-prev-label">Wcześniej grało: </span>
                      {radioPlayHistory[0] || ''}
                    </p>
                  </div>
                )}
              </div>
            </div>

            <button className={isFavorite ? 'accent active' : 'accent'} onClick={toggleFavorite}>
              {isFavorite ? 'W ulubionych' : 'Dodaj do ulubionych'}
            </button>
          </div>

          {mode === 'tv' && (
            <div className="tv-stage">
              <div className="tv-submode-bar">
                <button className={`tv-submode-btn${tvSubMode === 'channels' ? ' active' : ''}`} onClick={() => setTvSubMode('channels')}>📺 Kanały</button>
                <button className={`tv-submode-btn${tvSubMode === 'youtube' ? ' active' : ''}`} onClick={() => {
                  if (!checkPerm('canAdd')) return
                  setTvSubMode('youtube')
                  setCurrentTvChannel(null)
                  if (inSession) notifyAction('tvStateChange', { subMode: 'youtube', youtubeUrl: tvYoutubeUrl || '' })
                }}>▶ YouTube</button>
             
              </div>
              {tvSubMode === 'youtube' && (
                <div className="tv-yt-bar">
                  <input
                    className="tv-yt-input"
                    value={tvYoutubeInput}
                    onChange={e => { const v = e.target.value; setTvYoutubeInput(v); if (isValidYoutubeUrl(v.trim())) applyTvYoutubeUrl(v) }}
                    onKeyDown={e => { if (e.key === 'Enter' && isValidYoutubeUrl(tvYoutubeInput)) applyTvYoutubeUrl(tvYoutubeInput) }}
                    placeholder="Wklej link YouTube lub YouTube Live..."
                  />
                  <button
                    className="tv-yt-play-btn"
                    onClick={() => { if (isValidYoutubeUrl(tvYoutubeInput)) applyTvYoutubeUrl(tvYoutubeInput) }}
                  >▶</button>
                </div>
              )}
              <div ref={tvPlayerWrapRef} className="tv-player-wrap">
                {tvSubMode === 'channels' && currentTvChannel && (() => {
                  const expanded = tvExpandMode !== 'normal'

                  const exitExpand = () => {
                    window.playerBridge?.setWindowFullscreen?.(false)
                    setTvExpandMode('normal')
                  }

                  const playerEl = (
                    <div style={expanded
                      ? { position: 'fixed', inset: 0, zIndex: 2147483646, background: '#000' }
                      : { position: 'relative', width: '100%', height: '100%' }
                    }>
                      <TvChannelPlayer
                        key={`${currentTvChannel.id + currentTvChannel.url}-${tvStreamNonce}`}
                        channel={currentTvChannel}
                        videoRef={tvVideoRef}
                        onError={onTvError}
                        onPlaying={onTvPlaying}
                        onPause={onTvPause}
                        onStall={onTvStall}
                        volume={toEffectiveVolume(volumePercent, 'log')}
                        expanded={expanded}
                      />
                    </div>
                  )

                  return (
                    <>
                      {expanded && <div className="tv-placeholder"><span className="tv-placeholder-icon">📺</span><span>{currentTvChannel.name}</span></div>}
                      {playerEl}
                      {expanded
                        ? createPortal(
                          <div style={{ position: 'fixed', inset: 0, zIndex: 2147483647, background: 'transparent' }} className="tv-fs-portal">
                            <button className="tv-fs-close" title="Zamknij (Esc)" onClick={exitExpand}>✕</button>
                            <div className="tv-fs-bar">
                              <span className="tv-fs-channel">📺 {currentTvChannel.name}</span>
                              <div style={{ flex: 1 }} />
                              <div className="tv-fs-vol">
                                <button className="tv-fs-vol-icon" title="Wycisz/Włącz"
                                  onClick={() => setVolumePercent(v => v === 0 ? 35 : 0)}>
                                  {volumePercent === 0
                                    ? <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M16.5 12A4.5 4.5 0 0 0 14 7.97v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51A8.796 8.796 0 0 0 21 12c0-4.28-3-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06A8.99 8.99 0 0 0 17.73 18l1.98 2L21 18.73 4.27 3zM12 4L9.91 6.09 12 8.18V4z"/></svg>
                                    : volumePercent < 50
                                    ? <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M18.5 12A4.5 4.5 0 0 0 16 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02zM5 9v6h4l5 5V4L9 9H5z"/></svg>
                                    : <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/></svg>}
                                </button>
                                <input className="tv-fs-vol-slider" type="range" min="0" max="100" step="1"
                                  value={volumePercent}
                                  onChange={handleVolumeChange}
                                  onMouseUp={handleVolumeCommit}
                                  onTouchEnd={handleVolumeCommit}
                                  style={{ '--vol': `${volumePercent}%` }}
                                />
                                <span className="tv-fs-vol-num">{volumePercent}%</span>
                              </div>
                              <button className="tv-fs-btn" title={tvExpandMode === 'app' ? 'Wyjdź z monitora' : 'Pełny ekran monitora'}
                                onClick={() => {
                                  if (tvExpandMode === 'app') {
                                    setTvExpandMode('monitor')
                                    window.playerBridge?.setWindowFullscreen?.(true)
                                  } else {
                                    setTvExpandMode('app')
                                    window.playerBridge?.setWindowFullscreen?.(false)
                                  }
                                }}>
                                {tvExpandMode === 'monitor'
                                  ? <><svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z"/></svg><span>Tryb aplikacji</span></>
                                  : <><svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M3 5v4h2V5h4V3H5C3.9 3 3 3.9 3 5zm2 10H3v4c0 1.1.9 2 2 2h4v-2H5v-4zm14 4h-4v2h4c1.1 0 2-.9 2-2v-4h-2v4zm0-16h-4v2h4v4h2V5c0-1.1-.9-2-2-2z"/></svg><span>Pełny monitor</span></>}
                              </button>
                              <button className="tv-fs-btn tv-fs-exit-btn" onClick={exitExpand}>
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>
                                <span>Zamknij</span>
                              </button>
                            </div>
                          </div>,
                          document.body
                        )
                        : (
                          <div className="tv-inline-controls">
                            <button className="tv-exp-btn" style={{ right: 56 }}
                              title="Pełna aplikacja"
                              onClick={() => setTvExpandMode('app')}>
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z"/></svg>
                            </button>
                            <button className="tv-exp-btn" style={{ right: 12 }}
                              title="Pełny ekran monitora"
                              onClick={() => { setTvExpandMode('monitor'); window.playerBridge?.setWindowFullscreen?.(true) }}>
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M3 5v4h2V5h4V3H5C3.9 3 3 3.9 3 5zm2 10H3v4c0 1.1.9 2 2 2h4v-2H5v-4zm14 4h-4v2h4c1.1 0 2-.9 2-2v-4h-2v4zm0-16h-4v2h4v4h2V5c0-1.1-.9-2-2-2z"/></svg>
                            </button>
                          </div>
                        )}
                    </>
                  )
                })()}
                {tvSubMode === 'youtube' && tvYoutubeUrl && (() => {
                  const embedUrl = getYoutubeEmbedUrl(tvYoutubeUrl)
                  if (!embedUrl) return (
                    <div className="tv-error-overlay">
                      <span>⚠ Nie udało się odczytać linku YouTube</span>
                      <button onClick={() => { setTvYoutubeUrl(''); setTvYoutubeInput('') }}>Wyczyść</button>
                    </div>
                  )
                  const expanded = tvExpandMode !== 'normal'
                  const exitExpand = () => { window.playerBridge?.setWindowFullscreen?.(false); setTvExpandMode('normal') }

                  const injectCss = (attempt = 0) => {
                    try {
                      const doc = tvYtIframeRef.current?.contentDocument
                      if (!doc) { if (attempt < 30) setTimeout(() => injectCss(attempt + 1), 200); return }
                      if (doc.getElementById('app-yt-css')) return
                      const s = doc.createElement('style')
                      s.id = 'app-yt-css'
                      // controls=0 ukrywa chrome-bottom; te selektory usuwają resztę nakładek
                      s.textContent = `
                        .ytp-title, .ytp-title-text, .ytp-title-link,
                        .ytp-watermark,
                        .ytp-endscreen, .videowall-endscreen, .ytp-ce-element,
                        .ytp-cards-teaser, .ytp-cards-teaser-text, .ytp-cards-button,
                        .ytp-sb-subscribe, .ytp-autonav-toggle-button,
                        .ytp-chrome-top, .ytp-gradient-top,
                        .ytp-share-button, .ytp-watch-later-button,
                        .ytp-copy-link-button, .ytp-miniplayer-button
                        { display: none !important; }
                      `
                      doc.head?.appendChild(s)
                    } catch { if (attempt < 30) setTimeout(() => injectCss(attempt + 1), 200) }
                  }

                  const handleCc = () => {
                    try {
                      tvYtIframeRef.current?.contentDocument?.querySelector('.ytp-subtitles-button')?.click()
                    } catch {}
                    setTvYtCc(p => !p)
                  }

                  // iframe ZAWSZE w tym samym miejscu DOM — tylko styl się zmienia
                  // Dzięki temu React nie odmontowuje przy expand i video nie restartuje
                  return (
                    <>
                      <iframe
                        key={embedUrl}
                        ref={tvYtIframeRef}
                        src={embedUrl}
                        style={expanded
                          ? { position: 'fixed', inset: 0, zIndex: 2147483646, border: 'none', display: 'block', width: '100%', height: '100%' }
                          : { border: 'none', display: 'block', width: '100%', height: '100%' }
                        }
                        allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
                        allowFullScreen
                        title="YouTube"
                        onLoad={() => {
                          tvYtIframeRef.current?.contentWindow?.postMessage(
                            JSON.stringify({ event: 'listening', id: 1 }),
                            'https://www.youtube-nocookie.com'
                          )
                          injectCss()
                        }}
                      />

                      {/* Tryb normalny — CC u góry + expand u dołu */}
                      {!expanded && (
                        <>
                          <button
                            className={`tv-exp-btn tv-yt-cc-btn${tvYtCc ? ' active' : ''}`}
                            style={{ top: 14, right: 14, bottom: 'auto' }}
                            title={tvYtCc ? 'Wyłącz napisy' : 'Włącz napisy'}
                            onClick={handleCc}
                          >
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm-9 7H9.5v-.5h-2v3h2V13H11v1c0 .55-.45 1-1 1H7c-.55 0-1-.45-1-1v-4c0-.55.45-1 1-1h3c.55 0 1 .45 1 1v1zm7 0h-1.5v-.5h-2v3h2V13H18v1c0 .55-.45 1-1 1h-3c-.55 0-1-.45-1-1v-4c0-.55.45-1 1-1h3c.55 0 1 .45 1 1v1z"/></svg>
                            <span style={{ fontSize: '0.65rem', lineHeight: 1 }}>CC</span>
                          </button>
                          <div className="tv-inline-controls">
                            <button className="tv-exp-btn" style={{ right: 56 }}
                              title="Pełna aplikacja"
                              onClick={() => setTvExpandMode('app')}>
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z"/></svg>
                            </button>
                            <button className="tv-exp-btn" style={{ right: 12 }}
                              title="Pełny ekran monitora"
                              onClick={() => { setTvExpandMode('monitor'); window.playerBridge?.setWindowFullscreen?.(true) }}>
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M3 5v4h2V5h4V3H5C3.9 3 3 3.9 3 5zm2 10H3v4c0 1.1.9 2 2 2h4v-2H5v-4zm14 4h-4v2h4c1.1 0 2-.9 2-2v-4h-2v4zm0-16h-4v2h4v4h2V5c0-1.1-.9-2-2-2z"/></svg>
                            </button>
                          </div>
                        </>
                      )}

                      {/* Tryb rozszerzony — tylko kontrolki w portalu, iframe jest fixed powyżej */}
                      {expanded && createPortal(
                        <div style={{ position: 'fixed', inset: 0, zIndex: 2147483647, background: 'transparent', pointerEvents: 'none' }} className="tv-fs-portal">
                          <button className="tv-fs-close" style={{ pointerEvents: 'auto' }} title="Zamknij (Esc)" onClick={exitExpand}>✕</button>
                          <div className="tv-fs-bar" style={{ pointerEvents: 'auto' }}>
                            <span className="tv-fs-channel">▶ {tvYtTitle || 'YouTube'}</span>
                            <div style={{ flex: 1 }} />
                            {/* CC w pasku fullscreen */}
                            <button
                              className={`tv-fs-btn${tvYtCc ? ' active' : ''}`}
                              style={tvYtCc ? { background: 'rgba(91,141,240,0.25)', borderColor: 'rgba(91,141,240,0.6)', color: '#8eb4ff' } : undefined}
                              onClick={handleCc}
                              title={tvYtCc ? 'Wyłącz napisy' : 'Włącz napisy'}
                            >
                              <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm-9 7H9.5v-.5h-2v3h2V13H11v1c0 .55-.45 1-1 1H7c-.55 0-1-.45-1-1v-4c0-.55.45-1 1-1h3c.55 0 1 .45 1 1v1zm7 0h-1.5v-.5h-2v3h2V13H18v1c0 .55-.45 1-1 1h-3c-.55 0-1-.45-1-1v-4c0-.55.45-1 1-1h3c.55 0 1 .45 1 1v1z"/></svg>
                              <span>CC</span>
                            </button>
                            <div className="tv-fs-vol">
                              <button className="tv-fs-vol-icon" title="Wycisz/Włącz" onClick={() => setVolumePercent(v => v === 0 ? 35 : 0)}>
                                {volumePercent === 0
                                  ? <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M16.5 12A4.5 4.5 0 0 0 14 7.97v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51A8.796 8.796 0 0 0 21 12c0-4.28-3-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06A8.99 8.99 0 0 0 17.73 18l1.98 2L21 18.73 4.27 3zM12 4L9.91 6.09 12 8.18V4z"/></svg>
                                  : volumePercent < 50
                                  ? <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M18.5 12A4.5 4.5 0 0 0 16 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02zM5 9v6h4l5 5V4L9 9H5z"/></svg>
                                  : <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/></svg>}
                              </button>
                              <input className="tv-fs-vol-slider" type="range" min="0" max="100" step="1"
                                value={volumePercent} onChange={handleVolumeChange}
                                onMouseUp={handleVolumeCommit} onTouchEnd={handleVolumeCommit}
                                style={{ '--vol': `${volumePercent}%` }}
                              />
                              <span className="tv-fs-vol-num">{volumePercent}%</span>
                            </div>
                            <button className="tv-fs-btn" title={tvExpandMode === 'app' ? 'Pełny monitor' : 'Tryb aplikacji'}
                              onClick={() => {
                                if (tvExpandMode === 'app') { setTvExpandMode('monitor'); window.playerBridge?.setWindowFullscreen?.(true) }
                                else { setTvExpandMode('app'); window.playerBridge?.setWindowFullscreen?.(false) }
                              }}>
                              {tvExpandMode === 'monitor'
                                ? <><svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z"/></svg><span>Tryb aplikacji</span></>
                                : <><svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M3 5v4h2V5h4V3H5C3.9 3 3 3.9 3 5zm2 10H3v4c0 1.1.9 2 2 2h4v-2H5v-4zm14 4h-4v2h4c1.1 0 2-.9 2-2v-4h-2v4zm0-16h-4v2h4v4h2V5c0-1.1-.9-2-2-2z"/></svg><span>Pełny monitor</span></>}
                            </button>
                            <button className="tv-fs-btn tv-fs-exit-btn" onClick={exitExpand}>
                              <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M19 6.41L17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>
                              <span>Zamknij</span>
                            </button>
                          </div>
                        </div>,
                        document.body
                      )}
                    </>
                  )
                })()}
                {((tvSubMode === 'channels' && !currentTvChannel) || (tvSubMode === 'youtube' && !tvYoutubeUrl)) && (
                  <div className="tv-placeholder">
                    {tvSubMode === 'channels' ? (
                      <>
                        <span className="tv-placeholder-icon">
                          <svg width="52" height="52" viewBox="0 0 24 24" fill="currentColor"><path d="M21 3H3c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h5v2h8v-2h5c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 14H3V5h18v12z"/></svg>
                        </span>
                        <span className="tv-placeholder-title">Wybierz kanał z listy po prawej</span>
                        <span className="tv-placeholder-sub">Kliknij na kanał aby rozpocząć odtwarzanie</span>
                      </>
                    ) : (
                      <>
                        <span className="tv-placeholder-icon">
                          <svg width="52" height="52" viewBox="0 0 24 24" fill="currentColor"><path d="M10 15l5.19-3L10 9v6m11.56-7.83c.13.47.22 1.1.28 1.9.07.8.1 1.49.1 2.09L22 12c0 2.19-.16 3.8-.44 4.83-.25.9-.83 1.48-1.73 1.73-.47.13-1.33.22-2.65.28-1.3.07-2.49.1-3.59.1L12 19c-4.19 0-6.8-.16-7.83-.44-.9-.25-1.48-.83-1.73-1.73-.13-.47-.22-1.1-.28-1.9-.07-.8-.1-1.49-.1-2.09L2 12c0-2.19.16-3.8.44-4.83.25-.9.83-1.48 1.73-1.73.47-.13 1.33-.22 2.65-.28 1.3-.07 2.49-.1 3.59-.1L12 5c4.19 0 6.8.16 7.83.44.9.25 1.48.83 1.73 1.73z"/></svg>
                        </span>
                        <span className="tv-placeholder-title">Wklej link YouTube</span>
                        <span className="tv-placeholder-sub">Link zostanie odtworzony automatycznie po wklejeniu</span>
                      </>
                    )}
                  </div>
                )}
              </div>
              <div className="info-strip info-strip-tv">
                <span>{tvSubMode === 'youtube' ? 'YouTube TV' : 'Kanały TV'}</span>
                <span>
                  {tvSubMode === 'youtube'
                    ? (tvYtTitle || (tvYoutubeUrl ? 'Ładowanie danych filmu...' : 'Wklej link YouTube'))
                    : (currentTvChannel?.name || 'Wybierz kanał')}
                </span>
                <span className="info-strip-dot">
                  {tvSubMode === 'youtube'
                    ? (tvYtPlaying ? '● Na żywo' : '○ Stop')
                    : (tvIsPlaying ? '● Na żywo' : '○ Stop')}
                </span>
                <span className="info-strip-online"><i className="online-dot" />{onlineCount} online</span>
              </div>
            </div>
          )}

          <ElectricBorder
            colorBase="#a5a5a5b9"
            colorPeak="#ff6600"
            speed={(mode === 'radio' ? isRadioPlaying : isTrackPlaying) ? 0.15 : 0.08}
            speedMax={(mode === 'radio' ? isRadioPlaying : isTrackPlaying) ? 2.5 : 0.04}
            chaos={0.055}
            chaosMax={0.075}
            energyRef={electricEnergyRef}
            borderRadius={20}
            style={{ flex: 1, minHeight: 0, marginTop: 10, display: mode === 'tv' ? 'none' : undefined }}
          >
          <div className={`stage-visual ${mode}`} style={{ marginTop: 0 }}>
            <canvas ref={vizBgCanvasRef} className="viz-bg-canvas" />
            <div className="stage-clock">
              <div className="stage-clock-left">
                <span ref={clockHmRef} className="stage-clock-hm" />
                <span ref={clockSRef}  className="stage-clock-s"  />
              </div>
              <span className="stage-clock-sep" />
              <span ref={clockDateRef} className="stage-clock-date" />
              {weather && (
                <>
                  <span className="stage-clock-sep" />
                  <span className="stage-clock-now">
                    <span className="weather-icon">{weatherIcon(weather.code)}</span>
                    <span className="weather-temp">{weather.temp}°C</span>
                    <span className="weather-city">Warszawa</span>
                  </span>
                  <span className="stage-clock-sep" />
                  <div className="stage-clock-forecast">
                    {weather.forecast.map((day) => (
                      <span key={day.date} className="forecast-day">
                        <span className="forecast-dow">
                          {new Date(day.date + 'T12:00:00').toLocaleDateString('pl-PL', { weekday: 'short' })}
                        </span>
                        <span className="forecast-icon">{weatherIcon(day.code)}</span>
                        <span className="forecast-temps">
                          <span className="forecast-max">{day.max}°</span>
                          <span className="forecast-min">{day.min}°</span>
                        </span>
                      </span>
                    ))}
                  </div>
                </>
              )}
            </div>

            <div className="radio-stage-body">
                <div ref={audioMotionContainerRef} className="audio-motion-viz" />
                {tvActiveDevice && mode === 'player' && (
                  <div className="cast-streaming-overlay">
                    <span className="cast-streaming-dot" />
                    Streaming → {tvActiveDevice.name}
                  </div>
                )}
                {mode === 'player' && (
                  <div className={`player-idle-wave${isTrackPlaying ? ' hidden' : ''}`}>
                    {IDLE_BARS.map((h, i) => (
                      <div
                        key={i}
                        className="idle-bar"
                        style={{ height: `${h}%`, animationDelay: `${(i / 47 * 1.5).toFixed(2)}s` }}
                      />
                    ))}
                  </div>
                )}
                {mode === 'radio' && (
                  <div className={`player-idle-wave${isRadioPlaying ? ' hidden' : ''}`}>
                    {IDLE_BARS.map((h, i) => (
                      <div
                        key={i}
                        className="idle-bar"
                        style={{ height: `${h}%`, animationDelay: `${(i / 47 * 1.5).toFixed(2)}s` }}
                      />
                    ))}
                  </div>
                )}
                {mode === 'radio' && radioVisualizerStatus && (
                  <p className={isAlreadyOnStationStatus ? 'radio-viz-hint visible success' : 'radio-viz-hint visible'}>
                    {fallbackStationName ? (
                      <>
                        <span className="radio-viz-hint-line">
                          Radio <span className="radio-viz-hint-station">{fallbackStationName}</span> nie działa
                        </span>
                        <span className="radio-viz-hint-line secondary">Odpalamy stację podstawową</span>
                      </>
                    ) : radioVisualizerStatus}
                  </p>
                )}
                <LyricsOverlay
                  visible={lyricsVisible && mode === 'player'}
                  trackTitle={currentTrack?.title}
                  trackArtist={currentTrack?.author}
                  trackTime={trackTime}
                  trackDuration={trackDuration}
                  isPlaying={isTrackPlaying}
                  onSeek={(t) => {
                    setTrackTime(t)
                    if (playerRef.current) playerRef.current.currentTime = t
                  }}
                />
              </div>
            </div>
          </ElectricBorder>

          <div className="info-strip" style={{ display: mode === 'tv' ? 'none' : '' }}>
            {mode === 'radio' ? (
              <>
                <span>{countryFlagEmoji(currentStation?.countryCode)} {currentStation?.country || 'Online'}</span>
                <span>{(currentStation?.codec || 'STREAM').toUpperCase()} · {currentStation?.bitrate ? `${currentStation.bitrate} kbps` : 'Auto'}</span>
                {currentStation?.language ? <span>{currentStation.language}</span> : null}
                {currentStation?.votes > 0 ? <span>♥ {currentStation.votes > 999 ? `${(currentStation.votes / 1000).toFixed(1)}k` : currentStation.votes}</span> : null}
                {currentStation?.tags ? <span>{currentStation.tags.split(',')[0].trim()}</span> : null}
                <span className="info-strip-dot">{isRadioVisualLoading ? '○ Buforuje' : isRadioPlaying ? '● Na żywo' : '○ Stop'}</span>
                <span className="info-strip-online"><i className="online-dot" />{onlineCount} online</span>
              </>
            ) : (
              <>
                {currentTrack && isTrackReady && trackDuration > 0 ? (
                  <span className="info-strip-remaining">−{formatSeconds(Math.max(0, trackDuration - trackTime))}</span>
                ) : (
                  <span className="info-strip-remaining">{currentTrack?.duration || '—'}</span>
                )}
                {currentTrack ? (
                  <span>#{visibleTracks.findIndex((t) => t.id === currentTrack.id) + 1} / {visibleTracks.length}</span>
                ) : null}
                <span>{currentTrack?.author || 'YouTube'}</span>
                {isFavorite ? <span>★ Ulubiona</span> : null}
                <span className="info-strip-dot">{isTrackReady ? '● Gotowy' : '○ Ładowanie'}</span>
                <span className="info-strip-online"><i className="online-dot" />{onlineCount} online</span>
              </>
            )}
          </div>
        </article>

        <aside className="library-card">
          <div className="library-toolbar" style={{ display: mode === 'tv' ? 'none' : '' }}>
            <div className="segmented-control small">
              <button className={libraryView === 'all' ? 'active' : ''} onClick={() => setLibraryView('all')}>
                Wszystkie
              </button>
              <button className={libraryView === 'favorites' ? 'active' : ''} onClick={() => setLibraryView('favorites')}>
                ♥ Ulubione
              </button>
              <button className={`${libraryView === 'similar' ? 'active' : ''} similar-tab`} onClick={() => setLibraryView('similar')}>
                Podobne
              </button>
              {mode === 'player' && (
                <button className={`${libraryView === 'suggested' ? 'active' : ''} suggested-tab`} onClick={() => setLibraryView('suggested')}>
                  Kolejka
                  {activeQueue.length > 0 && <span className="suggested-badge">{activeQueue.length}</span>}
                </button>
              )}
              {mode === 'player' && (
                <button
                  className={`${libraryView === 'myyt' ? 'active' : ''} myyt-tab`}
                  onClick={() => {
                    setLibraryView('myyt')
                    if (ytLoggedIn && myPlaylists.length === 0) loadMyPlaylists()
                  }}
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><path d="M10 15l5.19-3L10 9v6m11.56-7.83c.13.47.22 1.1.28 1.9.07.8.1 1.49.1 2.09L22 12c0 2.19-.16 3.8-.44 4.83-.25.9-.83 1.48-1.73 1.73-.47.13-1.33.22-2.65.28-1.3.07-2.49.1-3.59.1L12 19c-4.19 0-6.8-.16-7.83-.44-.9-.25-1.48-.83-1.73-1.73-.13-.47-.22-1.1-.28-1.9-.07-.8-.1-1.49-.1-2.09L2 12c0-2.19.16-3.8.44-4.83.25-.9.83-1.48 1.73-1.73.47-.13 1.33-.22 2.65-.28 1.3-.07 2.49-.1 3.59-.1L12 5c4.19 0 6.8.16 7.83.44.9.25 1.48.83 1.73 1.73z"/></svg>
                  YT
                </button>
              )}
              {inSession && (
                <button className={`${libraryView === 'chat' ? 'active' : ''} chat-tab`} onClick={() => setLibraryView('chat')}>
                  Chat
                  {chatUnread > 0 && <span className="chat-unread-badge">{chatUnread > 99 ? '99+' : chatUnread}</span>}
                </button>
              )}
            </div>

          </div>

          <div className={`library-extras${(libraryView === 'chat' || libraryView === 'similar') ? ' library-extras--hidden' : ''}`} style={{ display: mode === 'tv' ? 'none' : '' }}>
          {mode === 'player' ? (
            <>
              <div className="filters-panel">
                <button
                  className={`filters-toggle ${filtersOpen ? 'open' : ''}`}
                  onClick={() => setFiltersOpen((v) => !v)}
                >
                  <span>Filtry</span>
                  <span className="filters-badge">
                    {(() => {
                      let active = 0
                      if (filters.types.length < 4) active++
                      if (filters.duration !== 'all') active++
                      if (filters.era !== 'all') active++
                      if (filters.genres.length > 0) active++
                      if (filters.languages.length > 0) active++
                      return active > 0 ? `${active} aktywne` : 'Wszystkie'
                    })()}
                  </span>
                  <span className="filters-chevron">{filtersOpen ? '▲' : '▼'}</span>
                </button>

                {filtersOpen && (
                  <div className="filters-body">
                    <div className="filters-section">
                      <p className="filters-label">Gatunek</p>
                      <div className="filters-chips">
                        {FILTER_GENRES.map((g) => (
                          <button
                            key={g.id}
                            className={`filter-chip ${filters.genres.includes(g.id) ? 'active' : ''}`}
                            onClick={() => setFilters((f) => ({
                              ...f,
                              genres: f.genres.includes(g.id)
                                ? f.genres.filter((x) => x !== g.id)
                                : [...f.genres, g.id],
                            }))}
                          >{g.label}</button>
                        ))}
                      </div>
                    </div>

                    <div className="filters-section">
                      <p className="filters-label">Język</p>
                      <div className="filters-chips">
                        {FILTER_LANGUAGES.map((l) => (
                          <button
                            key={l.id}
                            className={`filter-chip ${filters.languages.includes(l.id) ? 'active' : ''}`}
                            onClick={() => setFilters((f) => ({
                              ...f,
                              languages: f.languages.includes(l.id)
                                ? f.languages.filter((x) => x !== l.id)
                                : [...f.languages, l.id],
                            }))}
                          >{l.label}</button>
                        ))}
                      </div>
                    </div>

                    <div className="filters-section">
                      <p className="filters-label">Typ materiału</p>
                      <div className="filters-chips">
                        {FILTER_TYPES.map((t) => (
                          <button
                            key={t.id}
                            className={`filter-chip type-chip ${filters.types.includes(t.id) ? 'active' : ''}`}
                            onClick={() => setFilters((f) => ({
                              ...f,
                              types: f.types.includes(t.id)
                                ? f.types.filter((x) => x !== t.id)
                                : [...f.types, t.id],
                            }))}
                          >{t.label}</button>
                        ))}
                      </div>
                    </div>

                    <div className="filters-row2">
                      <div className="filters-section">
                        <p className="filters-label">Długość</p>
                        <div className="filters-chips">
                          {FILTER_DURATIONS.map((d) => (
                            <button
                              key={d.id}
                              className={`filter-chip ${filters.duration === d.id ? 'active' : ''}`}
                              onClick={() => setFilters((f) => ({ ...f, duration: d.id }))}
                            >{d.label}</button>
                          ))}
                        </div>
                      </div>

                      <div className="filters-section">
                        <p className="filters-label">Era</p>
                        <div className="filters-chips">
                          {FILTER_ERAS.map((e) => (
                            <button
                              key={e.id}
                              className={`filter-chip ${filters.era === e.id ? 'active' : ''}`}
                              onClick={() => setFilters((f) => ({ ...f, era: e.id }))}
                            >{e.label}</button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="filters-actions">
                      <button
                        className="filters-apply"
                        onClick={() => {
                          setSearchResults([])
                          setSearchTerm('')
                          setCuratedTracksKey((k) => k + 1)
                          setFiltersOpen(false)
                        }}
                      >Zastosuj i wyszukaj</button>
                      <button
                        className="filters-reset"
                        onClick={() => setFilters(DEFAULT_FILTERS)}
                      >Resetuj</button>
                    </div>
                  </div>
                )}
              </div>
              <form className="search-panel" onSubmit={(e) => { setShowSuggestions(false); handleTrackSearch(e) }}>
                <label htmlFor="search">Szukaj pojedynczych utworów</label>
                <div className="search-row" style={{ position: 'relative' }}>
                  <input
                    id="search"
                    value={searchTerm}
                    onChange={(event) => { setSearchTerm(event.target.value); setShowSuggestions(true) }}
                    onFocus={() => setShowSuggestions(true)}
                    onBlur={() => setTimeout(() => setShowSuggestions(false), 150)}
                    placeholder="np. Pezet Dom nad wodą, Quebonafide, J Cole"
                    autoComplete="off"
                  />
                  <button type="submit" className="primary">Szukaj</button>
                  {showSuggestions && suggestions.length > 0 && (
                    <div className="search-suggestions">
                      {suggestions.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          className="suggestion-item"
                          onMouseDown={() => {
                            setSearchTerm(s.title)
                            setShowSuggestions(false)
                          }}
                        >
                          <img
                            className="suggestion-art"
                            src={safeArt(s.thumbnail, s.title, 'track')}
                            alt=""
                            onError={(e) => withFallbackArt(e, s.title, 'track')}
                          />
                          <div className="suggestion-copy">
                            <span className="suggestion-title">{s.title}</span>
                            <span className="suggestion-author">{s.author}</span>
                          </div>
                          {s.duration && <span className="suggestion-duration">{s.duration}</span>}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </form>
            </>
          ) : (
            <div className="radio-filters">
              <div className="country-filter">
                <label htmlFor="country-filter">Kraj stacji</label>
                <select
                  id="country-filter"
                  value={countryFilter}
                  onChange={(event) => setCountryFilter(event.target.value)}
                >
                  <option value="ALL">Wszystkie kraje</option>
                  {countryOptions.map((option) => (
                    <option key={option.code} value={option.code}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="radio-genre-filter">
                <label>Gatunek</label>
                <div className="radio-genre-chips">
                  {RADIO_GENRES.map((g) => (
                    <button
                      key={g.id}
                      className={radioTagFilter === g.id ? 'filter-chip active' : 'filter-chip'}
                      onClick={() => setRadioTagFilter(g.id)}
                    >
                      {g.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          <div className="library-header" style={{ display: mode === 'tv' ? 'none' : '' }}>
            <div>
              <p className="stage-label">Lista źródeł</p>
              <h3>
                {mode === 'radio' ? 'Stacje' : 'Utwory'}
                <span className="count-pill count-pill--sm">
                  {libraryView === 'similar'
                    ? similarItems.length
                    : mode === 'radio'
                      ? (radioGardenMode ? rgResults.length : filteredStations.length)
                      : libraryView === 'suggested'
                        ? activeQueue.length
                        : libraryView === 'chat'
                          ? chatMessages.length
                          : visibleTracks.length}
                </span>
              </h3>
            </div>
            {mode === 'radio' ? (
              <div className="station-search">
                <input
                  type="text"
                  value={stationSearchTerm}
                  onChange={(event) => setStationSearchTerm(event.target.value)}
                  placeholder={radioGardenMode ? '🌍 Szukaj stacji...' : 'Szukaj stacji...'}
                />
                <button
                  className={`rg-toggle-btn${radioGardenMode ? ' active' : ''}`}
                  onClick={() => { setRadioGardenMode(v => !v); setRgResults([]); setStationSearchTerm('') }}
                  title="Radio Garden — stacje z całego świata"
                >🌍</button>
                {radioGardenMode && (
                  <select className="rg-country-inline" value={rgCountry} onChange={e => setRgCountry(e.target.value)}>
                    <option value="">🌍 Wszystkie</option>
                    <option value="PL">🇵🇱 PL</option>
                    <option value="US">🇺🇸 US</option>
                    <option value="GB">🇬🇧 GB</option>
                    <option value="DE">🇩🇪 DE</option>
                    <option value="FR">🇫🇷 FR</option>
                    <option value="ES">🇪🇸 ES</option>
                    <option value="IT">🇮🇹 IT</option>
                    <option value="BR">🇧🇷 BR</option>
                    <option value="JP">🇯🇵 JP</option>
                    <option value="TR">🇹🇷 TR</option>
                    <option value="RU">🇷🇺 RU</option>
                    <option value="UA">🇺🇦 UA</option>
                    <option value="SE">🇸🇪 SE</option>
                    <option value="NL">🇳🇱 NL</option>
                    <option value="AU">🇦🇺 AU</option>
                  </select>
                )}
              </div>
            ) : null}
          </div>

          {trackError && mode === 'player' ? (
            trackError === '__yt_login__' ? (
              <p className="status-copy error" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                Utwór 18+ wymaga zalogowania do YouTube.
                <button
                  style={{ fontSize: 12, padding: '2px 10px', borderRadius: 8, border: '1px solid #ffb05c', background: 'rgba(255,176,92,0.15)', color: '#ffb05c', cursor: 'pointer', whiteSpace: 'nowrap' }}
                  onClick={async () => {
                    await window.playerBridge?.youtubeLogin?.()
                    setTrackError('')
                    // Wymuś przeładowanie playera przez zmianę klucza
                    if (currentTrack) {
                      const saved = currentTrack
                      setCurrentTrack(null)
                      setTimeout(() => setCurrentTrack(saved), 300)
                    }
                  }}
                >Zaloguj do YouTube</button>
              </p>
            ) : (
              <p className="status-copy error">{trackError}</p>
            )
          ) : null}
          </div>

          {mode === 'tv' && (
            <div className="tv-library-top">
              {/* Filtry — jak radio-filters */}
              <div className="radio-filters">
                <div className="country-filter">
                  <label>Kategoria</label>
                  <div className="radio-genre-chips" style={{ flexWrap: 'wrap' }}>
                    {TV_CATEGORIES.map(cat => (
                      <button
                        key={cat.id}
                        className={`filter-chip${tvCategoryId === cat.id ? ' active' : ''}`}
                        onClick={() => { setTvCategoryId(cat.id); setTvSubMode('channels'); setTvChannelSearch(''); setTvChannelPage(0); setTvCountryFilter('') }}
                      >{cat.label}</button>
                    ))}
                  </div>
                </div>
                <div className="country-filter">
                  <label>Kraj kanału</label>
                  <div className="tv-country-picker" ref={tvCountryPickerRef}>
                    <button
                      type="button"
                      className={`tv-country-picker-btn${tvCountryPickerOpen ? ' open' : ''}`}
                      onClick={() => {
                        setTvCountryPickerOpen((v) => {
                          const next = !v
                          if (next) setTvCountrySearch('')
                          return next
                        })
                      }}
                    >
                      {tvCountryFilter
                        ? <img src={getCountryFlagImageUrl(tvCountryFilter)} alt="" className="tv-country-flag" loading="lazy" />
                        : <span className="tv-country-globe">🌐</span>}
                      <span>{tvCountryFilter ? formatCountryCodeLabel(tvCountryFilter) : 'Wszystkie kraje'}</span>
                      <span className="tv-country-caret">▾</span>
                    </button>
                    {tvCountryPickerOpen && (
                      <div className="tv-country-picker-menu">
                        <div className="tv-country-picker-search-wrap">
                          <input
                            className="tv-country-picker-search"
                            type="text"
                            value={tvCountrySearch}
                            onChange={(e) => setTvCountrySearch(e.target.value)}
                            placeholder="Szukaj kraju..."
                          />
                        </div>
                        <button
                          type="button"
                          className={`tv-country-picker-option${!tvCountryFilter ? ' active' : ''}`}
                          onClick={() => { setTvCountryFilter(''); setTvChannelPage(0); setTvCountryPickerOpen(false); setTvCountrySearch('') }}
                        >
                          <span className="tv-country-globe">🌐</span>
                          <span>Wszystkie kraje</span>
                        </button>
                        {tvVisibleCountryOptions.map((c) => (
                          <button
                            key={c}
                            type="button"
                            className={`tv-country-picker-option${tvCountryFilter === c ? ' active' : ''}`}
                            onClick={() => { setTvCountryFilter(c); setTvChannelPage(0); setTvCountryPickerOpen(false); setTvCountrySearch('') }}
                          >
                            <img src={getCountryFlagImageUrl(c)} alt="" className="tv-country-flag" loading="lazy" />
                            <span>{formatCountryCodeLabel(c)}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
              {/* Nagłówek listy — jak library-header */}
              <div className="library-header">
                <div>
                  <p className="stage-label">Lista źródeł</p>
                  <h3>Kanały <span className="count-pill count-pill--sm">{tvChannels.length}</span></h3>
                </div>
                {tvSubMode === 'channels' && (
                  <div className="station-search">
                    <input
                      type="text"
                      value={tvChannelSearch}
                      onChange={e => { setTvChannelSearch(e.target.value); setTvChannelPage(0) }}
                      placeholder="Szukaj kanału..."
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          <div
            ref={libraryListRef}
            className={`library-list${libraryView === 'chat' ? ' library-list--chat' : ''}`}
          >
            {mode === 'tv' && tvSubMode === 'channels' && (() => {
              if (tvLoading) return Array.from({ length: 8 }, (_, i) => (
                <div key={i} className="library-item skeleton" style={{ animationDelay: `${i * 0.06}s`, opacity: 0, animation: `fadeIn 0.3s ease ${i * 0.06}s forwards` }}>
                  <div className="skeleton-art" /><div className="skeleton-copy"><div className="skeleton-line wide" /><div className="skeleton-line narrow" /></div>
                </div>
              ))
              const q = tvChannelSearch.trim().toLowerCase()
              const filtered = tvChannels.filter(ch => {
                const channelCountries = getTvChannelCountryCodes(ch)
                if (tvCountryFilter && !channelCountries.includes(tvCountryFilter)) return false
                const countriesText = channelCountries.join(' ').toLowerCase()
                if (q && !ch.name.toLowerCase().includes(q) && !countriesText.includes(q)) return false
                return true
              })
              if (filtered.length === 0) return <div className="empty-state">{tvChannels.length === 0 ? 'Brak kanałów w tej kategorii.' : 'Brak wyników dla wyszukiwanej frazy.'}</div>
              const paginated = filtered.slice(tvChannelPage * TV_PAGE_SIZE, (tvChannelPage + 1) * TV_PAGE_SIZE)
              return <>
                {paginated.map(ch => {
                  const selected = currentTvChannel?.id === ch.id
                  return (
                    <div key={ch.id} className={`library-item${selected ? ' active' : ''}`} onClick={() => {
                            setTvPlayerError(false)
                          if (currentTvChannel?.id === ch.id) setTvStreamNonce(n => n + 1)
                            setCurrentTvChannel(ch)
                          }} style={{ cursor: 'pointer' }}>
                      <div className="item-art with-badge">
                        {ch.logo
                          ? <img src={safeArt(sanitizeTvLogoUrl(ch.logo), ch.name, 'radio')} alt="" onError={e => withFallbackArt(e, ch.name, 'radio')} />
                          : <span style={{ fontSize: '1.4rem' }}>📺</span>}
                        {ch.country && <span className="item-flag">{countryFlagEmoji(ch.country)}</span>}
                      </div>
                      <div className="item-copy">
                        <span className="item-title">{ch.name}</span>
                        <span className="item-meta">{ch.country || 'TV'}{selected ? ' · ● Live' : ''}</span>
                      </div>
                    </div>
                  )
                })}
                {filtered.length > TV_PAGE_SIZE && (
                  <div className="track-pagination">
                    <button className="load-more-btn" disabled={tvChannelPage === 0} onClick={() => { setTvChannelPage(p => p - 1); libraryListRef.current && (libraryListRef.current.scrollTop = 0) }}>← Poprzednie</button>
                    <span>{tvChannelPage * TV_PAGE_SIZE + 1}–{Math.min((tvChannelPage + 1) * TV_PAGE_SIZE, filtered.length)} / {filtered.length}</span>
                    <button className="load-more-btn" disabled={(tvChannelPage + 1) * TV_PAGE_SIZE >= filtered.length} onClick={() => { setTvChannelPage(p => p + 1); libraryListRef.current && (libraryListRef.current.scrollTop = 0) }}>Następne →</button>
                  </div>
                )}
              </>
            })()}
            {mode === 'tv' && tvSubMode === 'youtube' && (
              <div className="tv-yt-hint empty-state">
                <span>▶ Wklej link YouTube po lewej i oglądaj razem</span>
              </div>
            )}
            {mode === 'radio' && radioGardenMode && (
              rgLoading
                ? Array.from({ length: 6 }, (_, i) => (
                    <div key={i} className="library-item skeleton" style={{ animationDelay: `${i * 0.06}s`, opacity: 0, animation: `fadeIn 0.3s ease ${i * 0.06}s forwards` }}>
                      <div className="skeleton-art" /><div className="skeleton-copy"><div className="skeleton-line wide" /><div className="skeleton-line narrow" /></div>
                    </div>
                  ))
                : rgResults.length === 0
                  ? <div className="empty-state">{stationSearchTerm ? 'Brak wyników' : 'Wpisz nazwę stacji lub miasta...'}</div>
                  : rgResults.map(s => {
                      const selected = currentStation?.id === s.id
                      return (
                        <div
                          key={s.id}
                          className={`library-item${selected ? ' active' : ''}`}
                          onClick={() => handleRgPick(s)}
                          style={{ cursor: 'pointer' }}
                        >
                          <div className="item-art with-badge">
                            <img src={safeArt(s.favicon, s.name, 'radio')} alt="" onError={e => withFallbackArt(e, s.name, 'radio')} />
                            <span className="item-flag">{countryFlagEmoji(s.countryCode)}</span>
                          </div>
                          <div className="item-copy">
                            <span className="item-title">{s.name}</span>
                            <span className="item-meta">{s.country}{s.tags ? ` · ${s.tags.split(',').slice(0,2).join(', ')}` : ''}</span>
                          </div>
                        </div>
                      )
                    })
            )}

            {mode !== 'tv' && libraryView !== 'chat' && libraryView !== 'similar' && !(mode === 'radio' && radioGardenMode) && (mode === 'radio' ? radioLoading : trackLoading) && (mode === 'radio' ? filteredStations : visibleTracks).length === 0
              ? Array.from({ length: 8 }, (_, i) => (
                  <div key={i} className="library-item skeleton" style={{ animationDelay: `${i * 0.06}s`, opacity: 0, animation: `fadeIn 0.3s ease ${i * 0.06}s forwards` }}>
                    <div className="skeleton-art" />
                    <div className="skeleton-copy">
                      <div className="skeleton-line wide" style={{ animationDelay: `${i * 0.06}s` }} />
                      <div className="skeleton-line narrow" style={{ animationDelay: `${i * 0.06 + 0.1}s` }} />
                    </div>
                  </div>
                ))
              : null}
            {libraryView === 'similar' ? (
              similarLoading ? (
                Array.from({ length: 8 }).map((_, i) => (
                  <div key={i} className="library-item skeleton" style={{ animationDelay: `${i * 0.06}s`, opacity: 0, animation: `fadeIn 0.3s ease ${i * 0.06}s forwards` }}>
                    <div className="skeleton-art" />
                    <div className="skeleton-copy">
                      <div className="skeleton-line wide" style={{ animationDelay: `${i * 0.06}s` }} />
                      <div className="skeleton-line narrow" style={{ animationDelay: `${i * 0.06 + 0.1}s` }} />
                    </div>
                  </div>
                ))
              ) : similarItems.length === 0 ? (
                <div className="empty-state">
                  {mode === 'player' && !currentTrack ? 'Włącz jakiś utwór, żeby zobaczyć podobne.' : mode === 'radio' && !currentStation ? 'Włącz stację, żeby zobaczyć podobne.' : 'Brak podobnych wyników.'}
                </div>
              ) : similarItems.map((item) => {
                const selected = (mode === 'player' ? currentTrack?.id : currentStation?.id) === item.id
                const flag = mode === 'radio' ? countryFlagEmoji(item.countryCode) : 'YT'
                const art = mode === 'radio'
                  ? safeArt(item.favicon, item.name, 'radio')
                  : safeArt(item.thumbnail, item.title, 'track')
                return (
                  <LibraryItem
                    key={item.id}
                    item={item}
                    selected={selected}
                    mode={mode}
                    activeTrackRef={activeTrackRef}
                    art={art}
                    flag={flag}
                    canSuggest={mode === 'player'}
                    isSuggested={suggestedIds.has(item.id)}
                    onSelect={handleItemSelect}
                    onSuggest={handleItemSuggest}
                  />
                )
              })
            ) : libraryView === 'suggested' && mode === 'player' ? (
              activeQueue.length === 0 ? (
                <div className="empty-state">Kolejka jest pusta — dodaj utwory przyciskiem + przy każdym utworze.</div>
              ) : activeQueue.map((item) => (
                <div key={item.key} className="library-item suggestion-item">
                  <div className="item-art with-badge">
                    <img
                      src={safeArt(item.thumbnail, item.title, 'track')}
                      alt=""
                      onError={(event) => withFallbackArt(event, item.title, 'track')}
                    />
                    <span className="flag-badge small">YT</span>
                  </div>
                  <div className="item-copy">
                    <strong>{item.title}</strong>
                    <span>{item.author}</span>
                  </div>
                  <div className="suggestion-actions">
                    <button
                      className="suggestion-play-btn"
                      title="Odtwórz teraz"
                      onClick={() => { selectTrack(item); removeFromQueue(item.key) }}
                    >▶</button>
                    <button
                      className="suggestion-remove-btn"
                      title="Usuń z kolejki"
                      onClick={() => removeFromQueue(item.key)}
                    >✕</button>
                  </div>
                </div>
              ))
            ) : libraryView === 'myyt' && mode === 'player' ? (
              <div className="myyt-panel">
                {!ytLoggedIn ? (
                  <div className="myyt-login-prompt">
                    <svg width="40" height="40" viewBox="0 0 24 24" fill="rgba(255,176,92,0.6)"><path d="M10 15l5.19-3L10 9v6m11.56-7.83c.13.47.22 1.1.28 1.9.07.8.1 1.49.1 2.09L22 12c0 2.19-.16 3.8-.44 4.83-.25.9-.83 1.48-1.73 1.73-.47.13-1.33.22-2.65.28-1.3.07-2.49.1-3.59.1L12 19c-4.19 0-6.8-.16-7.83-.44-.9-.25-1.48-.83-1.73-1.73-.13-.47-.22-1.1-.28-1.9-.07-.8-.1-1.49-.1-2.09L2 12c0-2.19.16-3.8.44-4.83.25-.9.83-1.48 1.73-1.73.47-.13 1.33-.22 2.65-.28 1.3-.07 2.49-.1 3.59-.1L12 5c4.19 0 6.8.16 7.83.44.9.25 1.48.83 1.73 1.73z"/></svg>
                    <p>Zaloguj się do YouTube, aby zobaczyć swoje playlisty i odtwarzać treści 18+</p>
                    <button className="myyt-login-btn" onClick={async () => {
                      await window.playerBridge?.youtubeLogin?.()
                      const ok = await window.playerBridge?.youtubeCheckLogin?.()
                      setYtLoggedIn(!!ok)
                      if (ok) loadMyPlaylists()
                    }}>
                      Zaloguj przez Google
                    </button>
                  </div>
                ) : myPlaylistsLoading ? (
                  <div className="myyt-loading">
                    {Array.from({ length: 5 }, (_, i) => (
                      <div key={i} className="library-item skeleton" style={{ animationDelay: `${i * 0.06}s` }}>
                        <div className="skeleton-art" />
                        <div className="skeleton-copy">
                          <div className="skeleton-line wide" />
                          <div className="skeleton-line narrow" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : myPlaylists.length === 0 ? (
                  <div className="myyt-empty">
                    <p>Brak playlist na tym koncie.</p>
                    <button className="myyt-refresh-btn" onClick={loadMyPlaylists}>Odśwież</button>
                    <button className="myyt-logout-btn" onClick={async () => {
                      await window.playerBridge?.youtubeLogout?.()
                      setYtLoggedIn(false)
                      setMyPlaylists([])
                    }}>Wyloguj</button>
                  </div>
                ) : (
                  <>
                    <div className="myyt-header">
                      <span className="myyt-count">{myPlaylists.length} playlist</span>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button className="myyt-refresh-btn" onClick={loadMyPlaylists} title="Odśwież">↻</button>
                        <button className="myyt-logout-btn" onClick={async () => {
                          await window.playerBridge?.youtubeLogout?.()
                          setYtLoggedIn(false)
                          setMyPlaylists([])
                          setLibraryView('all')
                        }}>Wyloguj</button>
                      </div>
                    </div>
                    {myPlaylists.map(pl => (
                      <div key={pl.id} className={`library-item myyt-playlist-item${loadingPlaylistId === pl.id ? ' myyt-playlist-loading' : ''}`} onClick={async () => {
                        if (loadingPlaylistId) return
                        setLoadingPlaylistId(pl.id)
                        setTrackError('')
                        try {
                          const result = await window.playerBridge?.getPlaylistInnertube?.(pl.id)
                          const tracks = Array.isArray(result) ? result : (result?.tracks ?? [])
                          if (tracks.length > 0) {
                            startTransition(() => setSearchResults(tracks))
                            setActiveTrackQuery(`${pl.title} (${tracks.length} utworów)`)
                            setLibraryView('all')
                            selectTrack(tracks[0], true, false)
                          } else {
                            setTrackError('Nie udało się załadować playlisty.')
                          }
                        } catch (e) {
                          console.log('[myyt click] error:', e)
                          setTrackError('Błąd podczas ładowania playlisty.')
                        } finally {
                          setLoadingPlaylistId(null)
                        }
                      }} style={{ cursor: 'pointer' }}>
                        <div className="item-art">
                          <img src={pl.thumbnail} alt="" onError={e => { e.target.style.display='none' }} />
                        </div>
                        <div className="item-copy">
                          <strong>{pl.title}</strong>
                          <span>{pl.countText}</span>
                        </div>
                      </div>
                    ))}
                  </>
                )}
              </div>
            ) : libraryView === 'chat' ? (
              <div className="chat-panel">
                <div className="chat-messages">
                  {chatMessages.length === 0 && (
                    <div className="empty-state">Brak wiadomości — napisz coś!</div>
                  )}
                  {chatMessages.map((msg) => {
                    if (msg.system && !showSystemMsgs) return null
                    const time = new Date(msg.sentAt).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })

                    // Wiadomość systemowa
                    if (msg.system) {
                      return (
                        <div key={msg.key} className="chat-msg-system">
                          <span className="chat-msg-system-text">{msg.text}</span>
                          <span className="chat-msg-time">{time}</span>
                        </div>
                      )
                    }

                    // Prywatna wiadomość — widoczna tylko dla nadawcy, odbiorcy i hosta
                    if (msg.pmTo) {
                      const pmVisible = isHost || msg.nick === myNickname || msg.pmTo === myNickname
                      if (!pmVisible) return null
                      if (msg.pmTo === myNickname && msg.nick !== myNickname) lastPmSenderRef.current = msg.nick
                      const pmIsMe = msg.nick === myNickname
                      return (
                        <div key={msg.key} className={`chat-msg-pm${pmIsMe ? ' chat-msg-pm-out' : ''}`}>
                          <div className="chat-msg-header">
                            <span className="chat-pm-label">{pmIsMe ? `PM → ${msg.pmTo}` : `PM ← ${msg.nick}`}</span>
                            <span className="chat-msg-time">{time}</span>
                          </div>
                          <span className="chat-msg-text">{renderChatText(msg.text)}</span>
                        </div>
                      )
                    }

                    // Wiadomość /me (akcja)
                    if (msg.me) {
                      return (
                        <div key={msg.key} className="chat-msg-action">
                          <span className="chat-action-text">* {msg.nick} {msg.text}</span>
                          <span className="chat-msg-time">{time}</span>
                        </div>
                      )
                    }

                    // Zwykła wiadomość
                    const isMe = msg.nick === myNickname
                    const isFromHost = msg.nick === hostNick
                    const listener = sessionListeners.find(l => l.nickname === msg.nick)
                    const isMod = !isFromHost && listener && listener.canPlay && listener.canSkip && listener.canAdd
                    const safeNick = msg.nick?.replace(/[.#$[\]]/g, '_')
                    const muteEntry = chatMuted[safeNick]
                    const isMuted = muteEntry && (muteEntry.blocked || (muteEntry.until && muteEntry.until > Date.now()))
                    const muteSecsLeft = muteEntry && !muteEntry.blocked && muteEntry.until
                      ? Math.max(0, Math.ceil((muteEntry.until - Date.now()) / 1000))
                      : 0
                    return (
                      <div key={msg.key} className={`chat-msg${isMe ? ' chat-msg-me' : ''}${msg.deleted ? ' chat-msg-deleted' : ''}`}>
                        <div className="chat-msg-header">
                          {(isFromHost || isMod) && (
                            <span className={`chat-role-badge ${isFromHost ? 'chat-role-host' : 'chat-role-mod'}`}>
                              {isFromHost ? 'HOST' : 'MOD'}
                            </span>
                          )}
                          <span className="chat-msg-nick">{isMe ? 'Ty' : msg.nick}</span>
                          {isMuted && (
                            <span className="chat-muted-badge" title={muteEntry.blocked ? 'Zablokowany' : `Wyciszony: ${muteSecsLeft}s`}>
                              {muteEntry.blocked ? '🚫' : `⏱${muteSecsLeft}s`}
                            </span>
                          )}
                          <span className="chat-msg-time">{time}</span>
                        </div>
                        <span className="chat-msg-text">
                          {msg.deleted ? <em className="chat-deleted-text">Usunięte przez hosta</em> : renderChatText(msg.text)}
                        </span>
                        {isHost && !isMe && !msg.deleted && (
                          <div className="chat-mod-actions">
                            <button className="chat-mod-btn chat-mod-delete" title="Usuń wiadomość" onClick={() => deleteChatMsg(msg.key)}>✕</button>
                            {isMuted ? (
                              <button className="chat-mod-btn chat-mod-unmute" title="Odblokuj" onClick={() => unblockChatUser(msg.nick)}>🔊 Odblokuj</button>
                            ) : (
                              <>
                                <button className="chat-mod-btn" title="Wycisz 10s" onClick={() => muteChatUser(msg.nick, 10)}>⏱ 10s</button>
                                <button className="chat-mod-btn" title="Wycisz 30s" onClick={() => muteChatUser(msg.nick, 30)}>⏱ 30s</button>
                                <button className="chat-mod-btn chat-mod-block" title="Zablokuj całkowicie" onClick={() => blockChatUser(msg.nick)}>🚫 Blokuj</button>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    )
                  })}
                  <div ref={chatEndRef} />
                </div>
                {(() => {
                  const myKey = myNickname.replace(/[.#$[\]]/g, '_')
                  const myMute = chatMuted[myKey]
                  const blocked = myMute?.blocked
                  const secsLeft = myMute?.until ? Math.max(0, Math.ceil((myMute.until - Date.now()) / 1000)) : 0
                  const timedOut = secsLeft > 0
                  if (blocked) return <div className="chat-muted-info">🚫 Zostałeś zablokowany przez hosta.</div>
                  if (timedOut) return <div className="chat-muted-info">⏱ Wyciszony przez hosta — jeszcze {secsLeft}s.</div>
                  return (
                    <div className="chat-input-area">
                      {cmdSuggestions.length > 0 && (
                        <div className="chat-cmd-list" ref={cmdListRef}>
                          {cmdSuggestions.map((s, i) => (
                            <div
                              key={s.nick ? s.name : s.cmd}
                              className={`chat-cmd-item${i === cmdSuggestIdx ? ' active' : ''}${s.nick ? ' chat-cmd-nick-item' : ''}`}
                              onMouseDown={(e) => {
                                e.preventDefault()
                                if (s.nick) {
                                  const p = chatInput.trim().split(/\s+/)
                                  setChatInput(`${p[0]} ${s.name} `)
                                } else {
                                  setChatInput(s.argHint ? s.cmd + ' ' : s.cmd)
                                }
                                setCmdSuggestions([])
                                setCmdSuggestIdx(0)
                              }}
                            >
                              {s.nick ? (
                                <>
                                  <span className="cmd-nick-icon">👤</span>
                                  <span className="cmd-nick-name">{s.name}</span>
                                </>
                              ) : (
                                <>
                                  <span className="cmd-name">{s.cmd}</span>
                                  {s.argHint && <span className="cmd-arg">{s.argHint}</span>}
                                  <span className="cmd-desc">{s.desc}</span>
                                  <span className={`cmd-role cmd-role-${s.role}`}>{s.role === 'host' ? 'HOST' : s.role === 'mod' ? 'MOD' : ''}</span>
                                </>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="chat-input-row">
                        <input
                          className={`chat-input${chatInput.startsWith('/') ? ' chat-input-cmd' : ''}`}
                          type="text"
                          placeholder="Wiadomość lub /komenda..."
                          maxLength={300}
                          value={chatInput}
                          onChange={(e) => {
                            const val = e.target.value
                            setChatInput(val)
                            const parts = val.split(/\s+/)
                            const cmd = parts[0]?.toLowerCase()
                            // Autocomplete nicku po /msg
                            if (cmd === '/msg' && val.includes(' ')) {
                              const prefix = (parts[1] || '').toLowerCase()
                              const nicks = [...sessionListeners.map(l => l.nickname), hostNick]
                                .filter(n => n && n !== myNickname && n.toLowerCase().startsWith(prefix))
                              setCmdSuggestions(nicks.map(n => ({ nick: true, name: n })))
                              setCmdSuggestIdx(0)
                              return
                            }
                            // Autocomplete komend (brak spacji)
                            if (val.startsWith('/') && !val.includes(' ')) {
                              const filtered = CHAT_COMMANDS.filter(c => c.cmd.startsWith(val.toLowerCase()))
                              setCmdSuggestions(filtered)
                              setCmdSuggestIdx(0)
                            } else {
                              setCmdSuggestions([])
                            }
                          }}
                          onKeyDown={(e) => {
                            // Nawigacja po liście komend
                            if (cmdSuggestions.length > 0) {
                              if (e.key === 'ArrowDown') {
                                e.preventDefault()
                                const next = (cmdSuggestIdx + 1) % cmdSuggestions.length
                                setCmdSuggestIdx(next)
                                cmdListRef.current?.children[next]?.scrollIntoView({ block: 'nearest' })
                                return
                              }
                              if (e.key === 'ArrowUp') {
                                e.preventDefault()
                                const next = (cmdSuggestIdx - 1 + cmdSuggestions.length) % cmdSuggestions.length
                                setCmdSuggestIdx(next)
                                cmdListRef.current?.children[next]?.scrollIntoView({ block: 'nearest' })
                                return
                              }
                              if (e.key === 'Tab' || e.key === 'Enter') {
                                e.preventDefault()
                                const s = cmdSuggestions[cmdSuggestIdx]
                                if (s.nick) {
                                  const p = chatInput.trim().split(/\s+/)
                                  setChatInput(`${p[0]} ${s.name} `)
                                } else {
                                  setChatInput(s.argHint ? s.cmd + ' ' : s.cmd)
                                }
                                setCmdSuggestions([])
                                setCmdSuggestIdx(0)
                                return
                              }
                              if (e.key === 'Escape') { setCmdSuggestions([]); return }
                            }
                            // Tab dla uzupełniania nicku (/mute, /unmute)
                            if (e.key === 'Tab') {
                              e.preventDefault()
                              const parts = chatInput.trim().split(/\s+/)
                              const cmd = parts[0]?.toLowerCase()
                              if (['/mute', '/unmute'].includes(cmd) && sessionListeners.length > 0) {
                                const prefix = (parts[1] || '').toLowerCase()
                                const nicks = sessionListeners.map(l => l.nickname)
                                const matching = nicks.filter(n => n.toLowerCase().startsWith(prefix))
                                if (matching.length === 0) return
                                const idx = matching.indexOf(parts[1] ?? '')
                                const next = matching[(idx + 1) % matching.length]
                                setChatInput(`${cmd} ${next}${parts.slice(2).length ? ' ' + parts.slice(2).join(' ') : ''}`)
                              }
                              return
                            }
                            // Wyślij
                            if (e.key === 'Enter' && chatInput.trim()) {
                              if (chatInput.startsWith('/')) handleChatCommand(chatInput)
                              else sendChatMessage(chatInput)
                              setChatInput('')
                              setCmdSuggestions([])
                            }
                          }}
                          onBlur={() => setTimeout(() => setCmdSuggestions([]), 120)}
                        />
                        <button
                          className="chat-send-btn"
                          disabled={!chatInput.trim()}
                          onClick={() => {
                            if (chatInput.startsWith('/')) handleChatCommand(chatInput)
                            else sendChatMessage(chatInput)
                            setChatInput('')
                            setCmdSuggestions([])
                          }}
                        >{chatInput.startsWith('/') ? 'Wykonaj' : 'Wyślij'}</button>
                      </div>
                    </div>
                  )
                })()}
              </div>
            ) : (mode === 'radio' && radioGardenMode) ? null : mode === 'tv' ? null : (mode === 'radio' ? filteredStations.slice(0, visibleStationCount) : visibleTracks.slice(trackPage * PAGE_SIZE, (trackPage + 1) * PAGE_SIZE)).map((item) => {
              const selected = mode === 'radio' ? currentStation?.id === item.id : currentTrack?.id === item.id
              const flag = mode === 'radio' ? countryFlagEmoji(item.countryCode) : 'YT'
              const art = mode === 'radio'
                ? safeArt(item.favicon, item.name, 'radio')
                : safeArt(item.thumbnail, item.title, 'track')
              const canSuggest = mode === 'player'
              return (
                <LibraryItem
                  key={item.id}
                  item={item}
                  selected={selected}
                  mode={mode}
                  activeTrackRef={activeTrackRef}
                  art={art}
                  flag={flag}
                  canSuggest={canSuggest}
                  isSuggested={suggestedIds.has(item.id)}
                  onSelect={handleItemSelect}
                  onSuggest={handleItemSuggest}
                />
              )
            })}

            {mode === 'radio' && filteredStations.length > visibleStationCount && (
              <div ref={stationListSentinelRef} style={{ height: 20, opacity: 0 }} />
            )}
            {mode === 'player' && visibleTracks.length > PAGE_SIZE && (
              <div className="track-pagination">
                <button className="load-more-btn" disabled={trackPage === 0} onClick={() => { setTrackPage(p => p - 1); libraryListRef.current && (libraryListRef.current.scrollTop = 0) }}>
                  ← Poprzednie
                </button>
                <span>{trackPage * PAGE_SIZE + 1}–{Math.min((trackPage + 1) * PAGE_SIZE, visibleTracks.length)} / {visibleTracks.length}</span>
                <button className="load-more-btn" disabled={(trackPage + 1) * PAGE_SIZE >= visibleTracks.length} onClick={() => { setTrackPage(p => p + 1); libraryListRef.current && (libraryListRef.current.scrollTop = 0) }}>
                  Następne →
                </button>
              </div>
            )}
            {mode !== 'tv' && libraryView !== 'chat' && libraryView !== 'similar' && !(mode === 'radio' && radioGardenMode) && libraryView !== 'suggested' && (mode === 'radio' ? filteredStations : visibleTracks).length === 0 ? (
              <div className="empty-state">
                {libraryView === 'favorites'
                  ? 'Brak ulubionych w tym trybie.'
                  : mode === 'radio'
                    ? stationSearchTerm.trim()
                      ? 'Brak stacji dla wpisanej frazy.'
                      : 'Brak stacji dla wybranego kraju.'
                    : 'Brak utworów dla tej frazy.'}
              </div>
            ) : null}

            {mode === 'player' && libraryView === 'all' && trackHistory.length > 0 ? (
              <div className="previous-section">
                <button
                  className="history-toggle"
                  onClick={() => setHistoryExpanded((v) => !v)}
                >
                  <span>Historia odtwarzania ({trackHistory.length})</span>
                  <span className="history-chevron">{historyExpanded ? '▲' : '▼'}</span>
                </button>
                {historyExpanded && trackHistory.map((entry) => (
                  <button
                    key={`hist-${entry.track.id}-${entry.ts}`}
                    className="library-item previous"
                    onClick={() => { if (!checkPerm('canAdd')) return; selectTrack(entry.track, true, true) }}
                  >
                    <div className="item-art with-badge">
                      <img
                        src={safeArt(entry.track.thumbnail, entry.track.title, 'track')}
                        alt=""
                        onError={(event) => withFallbackArt(event, entry.track.title, 'track')}
                      />
                      <span className="flag-badge small">YT</span>
                    </div>
                    <div className="item-copy">
                      <strong>{entry.track.title}</strong>
                      <span>{[entry.track.author, entry.track.duration].filter(Boolean).join(' • ')}</span>
                    </div>
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </aside>
      </section>

      <footer className="bottom-player">
        <div className="bottom-nowplaying">
          {mode === 'tv' ? (
            <>
              {tvSubMode === 'youtube'
                ? tvYtThumbnail
                  ? <img key="tv-yt-art" src={tvYtThumbnail} alt="" style={{ width: 48, height: 36, borderRadius: 6, objectFit: 'cover', flexShrink: 0 }} />
                  : <div key="tv-yt-art" style={{ width: 48, height: 36, borderRadius: 6, background: 'rgba(255,50,50,0.12)', border: '1px solid rgba(255,80,80,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><svg width="20" height="20" viewBox="0 0 24 24" fill="#ff6060"><path d="M10 15l5.19-3L10 9v6m11.56-7.83c.13.47.22 1.1.28 1.9.07.8.1 1.49.1 2.09L22 12c0 2.19-.16 3.8-.44 4.83-.25.9-.83 1.48-1.73 1.73-.47.13-1.33.22-2.65.28-1.3.07-2.49.1-3.59.1L12 19c-4.19 0-6.8-.16-7.83-.44-.9-.25-1.48-.83-1.73-1.73-.13-.47-.22-1.1-.28-1.9-.07-.8-.1-1.49-.1-2.09L2 12c0-2.19.16-3.8.44-4.83.25-.9.83-1.48 1.73-1.73.47-.13 1.33-.22 2.65-.28 1.3-.07 2.49-.1 3.59-.1L12 5c4.19 0 6.8.16 7.83.44.9.25 1.48.83 1.73 1.73z"/></svg></div>
                : currentTvChannel?.logo
                  ? <img key="tv-art" src={safeArt(sanitizeTvLogoUrl(currentTvChannel.logo), currentTvChannel?.name, 'radio')} alt="" style={{ borderRadius: 8, objectFit: 'contain', background: 'rgba(255,255,255,0.07)' }} onError={e => withFallbackArt(e, currentTvChannel?.name, 'radio')} />
                  : <div key="tv-art" style={{ width: 48, height: 48, borderRadius: 8, background: 'rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><svg width="24" height="24" viewBox="0 0 24 24" fill="rgba(200,215,230,0.5)"><path d="M21 3H3c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h5v2h8v-2h5c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 14H3V5h18v12z"/></svg></div>
              }
              <div className="bottom-nowcopy">
                <p className="bottom-label">{tvSubMode === 'youtube' ? 'YouTube' : 'Teraz oglądasz'}</p>
                <p className="title-single-text compact">{tvSubMode === 'youtube' ? (tvYtTitle || tvYoutubeUrl || 'Wklej link YouTube') : (currentTvChannel?.name || 'Wybierz kanał')}</p>
              </div>
            </>
          ) : (
            <>
              <img
                key="music-art"
                src={playerArt}
                alt=""
                onError={(event) => withFallbackArt(event, mode === 'radio' ? currentStation?.name : currentTrack?.title, mode)}
              />
              <div className="bottom-nowcopy">
                <p className="bottom-label">Teraz odtwarzasz</p>
                {shouldScrollTitle ? (
                  <div className="title-marquee compact">
                    <div className="title-track">
                      <span>{currentTitle}</span>
                      <span>{currentTitle}</span>
                    </div>
                  </div>
                ) : (
                  <p className="title-single-text compact">{currentTitle}</p>
                )}
              </div>
            </>
          )}
        </div>

        <div className="bottom-center">
          <div className="bottom-controls">
            {mode === 'tv' ? (
              <>
                <button className="player-button ghost" onClick={() => {
                  if (tvSubMode === 'youtube') {
                    if (!checkPerm('canPlay')) return
                    const iframe = tvYtIframeRef.current
                    if (!iframe) return
                    const nextPlaying = !tvYtPlaying
                    const func = nextPlaying ? 'playVideo' : 'pauseVideo'
                    iframe.contentWindow.postMessage(JSON.stringify({ event: 'command', func, args: '' }), 'https://www.youtube-nocookie.com')
                    setTvYtPlaying(nextPlaying)
                    if (isHost) syncTvPositionNow(tvYtCurrentTime)
                    else if (inSession) notifyAction('tvPlayPause', { playing: nextPlaying })
                  } else {
                    const el = tvVideoRef.current
                    if (!el) return
                    if (tvIsPlaying) { el.pause(); setTvIsPlaying(false) }
                    else { el.play().catch(() => {}); setTvIsPlaying(true) }
                  }
                }}>
                  {(tvSubMode === 'youtube' ? tvYtPlaying : tvIsPlaying) ? 'Pause' : 'Play'}
                </button>
                {tvSubMode !== 'youtube' && (
                  <button className="player-button ghost" onClick={() => {
                    if (tvVideoRef.current) { tvVideoRef.current.currentTime = 0; tvVideoRef.current.play().catch(() => {}) }
                  }}>⟳ Od nowa</button>
                )}
              </>
            ) : mode === 'player' ? (
              <button className="player-button ghost" onClick={() => handleTrackPrevious(isTrackPlaying)}>
                Poprzednie
              </button>
            ) : null}

            {mode !== 'tv' && (
              <button className="player-button ghost" onClick={handlePlayPause}>
                {mode === 'radio'
                  ? isRadioPlaying ? 'Pause' : 'Play'
                  : isTrackPlaying ? 'Pause' : 'Play'}
              </button>
            )}

            {mode === 'radio' ? (
              <button className="player-button primary" onClick={handleStationNext} disabled={inSession && !isHost && !myPermissions.canSkip}>Nastepne</button>
            ) : mode === 'player' ? (
              <>
                <button className="player-button primary" onClick={() => handleTrackNext(isTrackPlaying)}>
                  {loadingMoreTracks ? 'Ladowanie...' : 'Dalej'}
                </button>
                <button className="player-button ghost" onClick={pickRandomTrack}>Losuj</button>
              </>
            ) : null}
          </div>

          {mode === 'tv' ? (
            tvSubMode === 'youtube' ? (() => {
              if (tvYtDuration > 0) {
                const pct = Math.min(100, (tvYtCurrentTime / tvYtDuration) * 100).toFixed(2)
                return (
                  <div className="bottom-track">
                    <span>{formatSeconds(Math.round(tvYtCurrentTime))}</span>
                    <div className="track-slider-wrap">
                      <div className="track-slider-fill" style={{ '--pct': `${pct}%` }} />
                      <div className="track-slider-thumb" style={{ '--pct': `${pct}%` }} />
                      <input
                        className="track-slider-input"
                        type="range" min="0" max={Math.ceil(tvYtDuration)} step="1"
                        value={Math.round(tvYtCurrentTime)}
                        onChange={e => {
                          if (!checkPerm('canPlay')) return
                          const v = Number(e.target.value)
                          setTvYtCurrentTime(v)
                          tvYtIframeRef.current?.contentWindow?.postMessage(
                            JSON.stringify({ event: 'command', func: 'seekTo', args: [v, true] }),
                            'https://www.youtube-nocookie.com'
                          )
                        }}
                        onMouseUp={e => {
                          if (!checkPerm('canPlay')) return
                          const v = Number(e.currentTarget.value)
                          if (isHost) syncTvPositionNow(v)
                          else if (inSession) notifyAction('tvSeek', { position: v })
                        }}
                        onTouchEnd={e => {
                          if (!checkPerm('canPlay')) return
                          const v = Number(e.currentTarget.value)
                          if (isHost) syncTvPositionNow(v)
                          else if (inSession) notifyAction('tvSeek', { position: v })
                        }}
                      />
                    </div>
                    <span>{formatSeconds(Math.round(tvYtDuration))}</span>
                  </div>
                )
              }
              return (
                <div className="tv-live-simple">
                  <span className={`tv-live-dot${tvYtPlaying ? ' on' : ''}`} />
                  <span>{tvYtPlaying ? 'LIVE' : 'STOP'}</span>
                </div>
              )
            })() : tvHasDvr && tvSeekableEnd > tvSeekableStart ? (() => {
              // Pasek DVR — pokazuj tylko ostatnie 3 minuty (rolling window) dla płynniejszego seeka.
              const dvrEnd = Math.max(tvSeekableStart, tvSeekableEnd - TV_DVR_LIVE_BUFFER)
              const dvrStart = Math.max(tvSeekableStart, dvrEnd - TV_DVR_MAX_WINDOW_SECONDS)
              const dvrRange = Math.max(1, dvrEnd - dvrStart)
              const clampedTime = Math.min(dvrEnd, Math.max(dvrStart, tvCurrentTime))
              const pct = Math.min(100, ((clampedTime - dvrStart) / dvrRange) * 100).toFixed(2)
              const behindSec = Math.max(0, Math.ceil(dvrEnd - clampedTime))
              const isAtLive = behindSec <= 1
              return (
                <div className="bottom-track tv-dvr-track">
                  <span className="tv-dvr-behind">
                    {isAtLive ? 'LIVE' : `-${formatSeconds(behindSec)}`}
                  </span>
                  <div className="track-slider-wrap">
                    <div className="track-slider-fill" style={{ '--pct': `${pct}%` }} />
                    <div className="track-slider-thumb" style={{ '--pct': `${pct}%` }} />
                    <input
                      className="track-slider-input"
                      type="range"
                      min={Math.floor(dvrStart)}
                      max={Math.ceil(dvrEnd)}
                      step="1"
                      value={Math.round(clampedTime)}
                      onChange={e => {
                        const v = Math.min(Math.ceil(dvrEnd), Math.max(Math.floor(dvrStart), Number(e.target.value)))
                        if (tvVideoRef.current) tvVideoRef.current.currentTime = v
                        setTvCurrentTime(v)
                      }}
                    />
                  </div>
                  <button
                    className={`tv-live-btn${isAtLive ? ' active' : ''}`}
                    onClick={() => {
                      const el = tvVideoRef.current
                      if (!el || el.seekable.length === 0) return
                      const seekStart = el.seekable.start(0)
                      const seekEnd = el.seekable.end(0)
                      const liveTarget = Math.max(seekStart, seekEnd - TV_DVR_LIVE_BUFFER)
                      el.currentTime = liveTarget
                      setTvCurrentTime(liveTarget)
                      el.play?.().then(() => setTvIsPlaying(true)).catch(() => recoverTvStream())
                    }}
                  >● LIVE</button>
                </div>
              )
            })() : (
              <div className="tv-live-simple">
                <span className={`tv-live-dot${tvIsPlaying ? ' on' : ''}`} />
                <span>{tvIsPlaying ? 'LIVE' : 'STOP'}</span>
              </div>
            )
          ) : mode === 'radio' ? (
            <div className={`live-progress${isRadioPlaying ? ' playing' : ' paused'}`} aria-label="Radio live">
              <div className="live-progress-track">
                <div className="live-progress-fill"></div>
                <span className="live-progress-dot"></span>
              </div>
              <span className="live-pill">{isRadioPlaying ? 'LIVE' : 'STOP'}</span>
            </div>
          ) : (() => {
            const dur = Math.max(trackDuration || currentTrack?.seconds || 0, 1)
            const pct = Math.min(100, (Math.min(trackTime, dur) / dur) * 100).toFixed(3)
            return (
              <div className="bottom-track">
                <span ref={seekTimeDisplayRef}>{formatSeconds(trackTime)}</span>
                <div className={`track-slider-wrap${isSeeking ? ' seeking' : ''}`}>
                  <div ref={seekBufferRef} className="track-slider-buffer" />
                  <div ref={seekFillRef} className="track-slider-fill" style={{ '--pct': `${pct}%` }} />
                  <div ref={seekThumbRef} className="track-slider-thumb" style={{ '--pct': `${pct}%` }} />
                  <input
                    className="track-slider-input"
                    type="range"
                    min="0"
                    max={dur}
                    step="1"
                    value={Math.min(trackTime, dur)}
                    disabled={inSession && !isHost && !myPermissions.canPlay}
                    onChange={handleSeekTrack}
                    onMouseDown={() => { isSeekingRef.current = true; setIsSeeking(true) }}
                    onMouseUp={handleSeekCommit}
                    onTouchStart={() => { isSeekingRef.current = true; setIsSeeking(true) }}
                    onTouchEnd={handleSeekCommit}
                  />
                </div>
                <span>{formatSeconds(dur)}</span>
              </div>
            )
          })()}
        </div>

        <div className="volume-control">
          <button
            className="volume-icon-btn"
            onClick={() => setVolumePercent((v) => {
              if (v === 0) return lastVolumeBeforeMuteRef.current
              lastVolumeBeforeMuteRef.current = v
              return 0
            })}
            aria-label={volumePercent === 0 ? 'Włącz dźwięk' : 'Wycisz'}
            title={volumePercent === 0 ? 'Włącz dźwięk' : 'Wycisz'}
          >
            {volumePercent === 0 ? (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M16.5 12A4.5 4.5 0 0 0 14 7.97v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51A8.796 8.796 0 0 0 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3 3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06A8.99 8.99 0 0 0 17.73 19L19 20.27 20.27 19 5.27 4 4.27 3zM12 4 9.91 6.09 12 8.18V4z"/></svg>
            ) : volumePercent < 40 ? (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M18.5 12A4.5 4.5 0 0 0 16 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02zM5 9v6h4l5 5V4L9 9H5z"/></svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/></svg>
            )}
          </button>
          <div className="volume-slider-wrap">
            <div ref={volumeFillRef} className="volume-slider-fill" style={{ '--pct': `${volumePercent}%` }} />
            <div ref={volumeThumbRef} className="volume-slider-thumb" style={{ '--pct': `${volumePercent}%` }} />
            <input
              className="volume-slider-input"
              type="range"
              min="0"
              max="100"
              step="1"
              value={volumePercent}
              onChange={handleVolumeChange}
              onMouseUp={handleVolumeCommit}
              onTouchEnd={handleVolumeCommit}
            />
          </div>
          <span ref={volumeLabelRef} className="volume-label">{volumePercent}%</span>
        </div>

      </footer>

      {sessionToast && (
        <div className="session-toast">{sessionToast}</div>
      )}

      {sessionModalOpen && (
        <div className="together-overlay" onClick={e => { if (e.target === e.currentTarget) setSessionModalOpen(false) }}>
          <div className="together-modal">
            <button className="together-modal-close" onClick={() => setSessionModalOpen(false)}>✕</button>
            <h2>Słuchaj razem</h2>

            {!inSession ? (
              <>
                <div className="together-nickname-row">
                  <label className="together-nickname-label">Twój nick</label>
                  <input
                    className="together-nickname-input"
                    placeholder="Wpisz swój nick..."
                    value={myNickname}
                    onChange={e => {
                      setMyNickname(e.target.value)
                      localStorage.setItem('together-nickname', e.target.value)
                    }}
                    maxLength={20}
                  />
                </div>

                <button
                  className="together-modal-create"
                  onClick={() => { soundCreateSession(); createSession() }}
                  disabled={togetherLoading}
                >
                  {togetherLoading ? 'Tworzenie...' : 'Utwórz sesję'}
                </button>

                <div className="together-divider">lub dołącz</div>

                <div className="together-join-row">
                  <input
                    className="together-code-input"
                    placeholder="Wpisz kod (np. XK7F2)"
                    value={joinCodeInput}
                    onChange={e => setJoinCodeInput(e.target.value.toUpperCase())}
                    onKeyDown={e => e.key === 'Enter' && joinSession(joinCodeInput)}
                    maxLength={6}
                  />
                  <button
                    className="together-join-btn"
                    onClick={() => joinSession(joinCodeInput)}
                    disabled={togetherLoading || joinCodeInput.length < 4}
                  >
                    {togetherLoading ? 'Dołączanie...' : 'Dołącz'}
                  </button>
                </div>

                {togetherError && <p className="together-error">{togetherError}</p>}
              </>
            ) : (
              <>
                <div className="together-session-info">
                  {isHost ? (
                    <>
                      <p className="together-label">Twój kod sesji</p>
                      <div className="together-code-display">
                        {sessionCode}
                      </div>
                      <button
                        className={`together-copy-btn${codeCopied ? ' copied' : ''}`}
                        onClick={handleCopyCode}
                        title={codeCopied ? 'Skopiowano!' : 'Kopiuj kod'}
                      >
                        {codeCopied
                          ? <><svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg> Skopiowano!</>
                          : <><svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg> Kopiuj</>
                        }
                      </button>
                      <p className="together-listeners">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z"/></svg>
                        {listenerCount} {listenerCount === 1 ? 'osoba słucha' : 'osoby słuchają'}
                      </p>

                      {sessionListeners.length > 0 && (
                        <div className="together-listeners-list">
                          <p className="together-perm-header">Uprawnienia słuchaczy</p>
                          {sessionListeners.map(l => {
                            const isMod = l.canPlay && l.canSkip && l.canAdd
                            return (
                              <div key={l.key} className="together-listener-row">
                                <span className="together-listener-nick">{l.nickname}</span>
                                <button
                                  className={`together-perm-btn ${isMod ? 'active' : ''}`}
                                  onClick={() => setModerator(l.key, !isMod)}
                                >
                                  {isMod ? '★ Moderator' : '☆ Moderator'}
                                </button>
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <p className="together-label">Połączono z sesją</p>
                      <div className="together-code-display">{sessionCode}</div>
                      <p className="together-listeners">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z"/></svg>
                        {listenerCount} {listenerCount === 1 ? 'osoba słucha' : 'osoby słuchają'}
                      </p>
                      <div className="together-my-perms">
                        <p className="together-perm-header">Twoje uprawnienia</p>
                        <div className="together-perm-status-row">
                          {myPermissions.canPlay && myPermissions.canSkip && myPermissions.canAdd
                            ? <span className="together-perm-status on">★ Moderator</span>
                            : <span className="together-perm-status off">Brak uprawnień</span>
                          }
                        </div>
                      </div>
                    </>
                  )}
                </div>
                <button className="together-leave-btn" onClick={leaveSession}>
                  {isHost ? 'Zakończ sesję' : 'Opuść sesję'}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </main>

    {updateInfo?.hasUpdate && (
      <UpdateModal
        updateInfo={updateInfo}
        onDismiss={() => setUpdateInfo(null)}
      />
    )}

    {versionPopupOpen && (
      <VersionPopup version={appVersion} history={versionHistory} onClose={() => setVersionPopupOpen(false)} />
    )}

    {appVersion && (
      <button className="app-version-badge" onClick={() => setVersionPopupOpen(true)}>
        v{appVersion}
      </button>
    )}

    {sessionEndedMsg && (() => {
      const hasDetails = sessionEndedMsg.includes('\n')
      const [mainMsg, ...detailParts] = sessionEndedMsg.split('\n')
      const details = detailParts.join('\n')
      const copyText = `[OnePlayer - błąd sesji]\n${sessionEndedMsg}\nWersja: ${appVersion}\nCzas: ${new Date().toLocaleString('pl-PL')}`
      return (
        <div className="session-ended-overlay">
          <div className="session-ended-modal">
            <div className="session-ended-icon">⚡</div>
            <h2 className="session-ended-title">Sesja zakończona</h2>
            <p className="session-ended-reason">{mainMsg}</p>
            {hasDetails && (
              <div className="session-ended-error-box">
                <span className="session-ended-error-text">{details}</span>
                <button
                  className="session-ended-copy"
                  onClick={() => navigator.clipboard.writeText(copyText)}
                  title="Skopiuj błąd"
                >
                  📋 Kopiuj błąd
                </button>
              </div>
            )}
            <button className="session-ended-ok" onClick={() => setSessionEndedMsg(null)}>OK</button>
          </div>
        </div>
      )
    })()}

    {mode === 'radio' && pingMs !== null && (
      <div className={`ping-badge-inline ${isRadioVisualLoading ? 'ping-loading' : !isRadioPlaying ? 'ping-paused' : pingMs < 0 ? 'ping-off' : pingMs < 100 ? 'ping-good' : pingMs < 300 ? 'ping-ok' : 'ping-bad'}`}>
        <span className="ping-dot" />
        {isRadioVisualLoading ? (
          <span className="ping-dots"><span /><span /><span /></span>
        ) : !isRadioPlaying ? (
          <span className="ping-label">⏾ OFF</span>
        ) : (
          <span className="ping-label">{pingMs < 0 ? '×' : `${pingMs >= 1000 ? '999+' : pingMs}ms`}</span>
        )}
      </div>
    )}

    {monopolyOpen && (
      <MonopolyGame
        open={monopolyOpen}
        onClose={() => setMonopolyOpen(false)}
        sessionCode={sessionCode}
        myNickname={myNickname}
        isHost={isHost}
        initialPlayers={monopolyPlayers}
        gameDurationSeconds={monopolyDuration}
        nowPlayingName={mode === 'radio' ? currentStation?.name : currentTrack?.title}
        nowPlayingMode={mode}
      />
    )}

    {gameLobbyOpen && (
      <GameLobby
        open={gameLobbyOpen}
        onClose={() => setGameLobbyOpen(false)}
        sessionCode={sessionCode}
        myNickname={myNickname}
        isHost={isHost}
        gameState={gameState}
        onStartGame={(players, duration) => {
          setGameState('playing')
          setMonopolyPlayers(players)
          setMonopolyDuration(duration ?? 7200)
          setMonopolyOpen(true)
        }}
      />
    )}

    {showSizePanel && createPortal(
      <div className="size-panel">
        <div className="size-panel-title">Rozmiar okna</div>
        <div className="size-panel-list">
          {ZOOM_NAMES.map((name, i) => (
            <button
              key={i}
              className={`size-option${i === (pendingZoom ?? zoomIdx) ? ' selected' : ''}`}
              onClick={() => setPendingZoom(i === zoomIdx ? null : i)}
            >{name}{i === zoomIdx ? ' ✓' : ''}</button>
          ))}
        </div>
        {pendingZoom !== null && pendingZoom !== zoomIdx && (
          <button className="size-apply-btn" onClick={async () => {
            await window.playerBridge?.setZoom?.(pendingZoom)
            setShowSizePanel(false)
            setPendingZoom(null)
          }}>
            Zastosuj
          </button>
        )}
      </div>,
      document.body
    )}

    </>
  )
}

export default App
