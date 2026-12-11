"""Loopback-only synthetic API for the Android GIF editor QA runner."""

from copy import deepcopy
from datetime import datetime, timezone
from http.client import HTTPConnection, HTTPException
from http.server import BaseHTTPRequestHandler
import json
import re
from threading import Lock
from time import time
from urllib.parse import parse_qs, urlsplit


FIXTURE_SLUG = 'android-gif-qa'
FIXTURE_LINK_TOKEN = 'android-gif-qa-link'
FIXTURE_INITIAL_PRESET = 'intro-01'
FIXTURE_INITIAL_VERSION = 1

SESSION_TOKEN = 'android-gif-qa-session'
EVENT_TYPE = 'wedding'
PAGE_PATH = f'/api/mobile/client-editor/pages/{FIXTURE_SLUG}'
PREVIEW_PATH = '/mobile-gif-intro-preview/'
PRESET_ID = re.compile(r'intro-(0[1-9]|1[0-2])')
ASSET_PATH = re.compile(
    r'/assets/invitation-intro/(universal-2s\.gif|poster\.webp|(?:intro-(?:0[2-9]|1[0-2]))\.(?:gif|webp))'
)
FEATURES = {
    'maxGalleryImages': 10,
    'shareMode': 'none',
    'showMusic': False,
    'showCountdown': False,
    'showGuestbook': False,
}
PERMISSIONS = {
    'canViewDashboard': True,
    'canEditInvitation': True,
    'canManageGuestbook': False,
    'canUploadImages': False,
    'canManagePublication': False,
    'canManageDisplayPeriod': False,
    'canManageTickets': False,
    'canIssueLinkToken': False,
}
DISPLAY_PERIOD = {'enabled': False, 'startDate': None, 'endDate': None}
LINKS = {
    'publicUrl': f'http://127.0.0.1:19999/{FIXTURE_SLUG}/',
    'previewUrls': {'default': f'http://127.0.0.1:19999/{FIXTURE_SLUG}/'},
}


class GifIntroQaState:
    """Own the fake backend state independently of the Expo Go process."""

    def __init__(self):
        self._lock = Lock()
        self._events = []
        self._page = {
            'slug': FIXTURE_SLUG,
            'version': FIXTURE_INITIAL_VERSION,
            'published': False,
            'defaultTheme': 'simple',
            'productTier': 'standard',
            'features': FEATURES,
            'hasCustomConfig': True,
            'dataSource': 'sample',
            'lastSavedAt': None,
            'config': {
                'slug': FIXTURE_SLUG,
                'eventType': EVENT_TYPE,
                'displayName': 'Android QA 가상 청첩장',
                'description': '네이티브 GIF 편집 검증용 데이터',
                'date': '2027-04-17',
                'weddingDateTime': {'year': 2027, 'month': 3, 'day': 17, 'hour': 14, 'minute': 0},
                'venue': '가상 예식장',
                'groomName': '가상 신랑',
                'brideName': '가상 신부',
                'couple': {'groom': {'name': '가상 신랑'}, 'bride': {'name': '가상 신부'}},
                'introStyle': 'none',
                'introPresetId': FIXTURE_INITIAL_PRESET,
                'productTier': 'standard',
                'features': FEATURES,
                'variants': {'simple': {'available': True, 'path': f'/{FIXTURE_SLUG}/', 'displayName': '기본형'}},
            },
        }

    def _record_page(self, kind, **details):
        self._events.append({
            'kind': kind,
            'introPresetId': self._page['config']['introPresetId'],
            'version': self._page['version'],
            **details,
        })

    def session_response(self, exchange=False):
        with self._lock:
            self._record_page('exchange' if exchange else 'session')
            page = self._page
            response = {
                'authenticated': True,
                'pageSlug': FIXTURE_SLUG,
                'permissions': PERMISSIONS,
                'links': LINKS,
                'dashboardPage': page,
                'page': {
                    'slug': FIXTURE_SLUG,
                    'displayName': page['config']['displayName'],
                    'published': page['published'],
                    'productTier': page['productTier'],
                    'defaultTheme': page['defaultTheme'],
                    'features': page['features'],
                    'ticketCount': 0,
                    'displayPeriod': DISPLAY_PERIOD,
                },
            }
            if exchange:
                response['session'] = {
                    'pageSlug': FIXTURE_SLUG,
                    'token': SESSION_TOKEN,
                    'expiresAt': int((time() + 3600) * 1000),
                }
            return deepcopy(response)

    def dashboard(self):
        with self._lock:
            self._record_page('dashboard')
            return deepcopy({
                'page': self._page,
                'permissions': PERMISSIONS,
                'links': LINKS,
                'ticketCount': 0,
                'displayPeriod': DISPLAY_PERIOD,
                'comments': [],
                'commentCount': 0,
                'commentsIncluded': False,
            })

    def save(self, body):
        config = body.get('config')
        version = body.get('expectedVersion')
        if (body.get('action') != 'save' or body.get('published') is not False
                or body.get('defaultTheme') != 'simple' or not isinstance(config, dict)
                or type(version) is not int or config.get('slug') != FIXTURE_SLUG
                or config.get('eventType') != EVENT_TYPE):
            return 400, {'error': 'Invalid synthetic save request.'}

        preset_id = config.get('introPresetId')
        if not isinstance(preset_id, str) or not (preset_id == 'none' or PRESET_ID.fullmatch(preset_id)):
            return 400, {'error': 'Invalid synthetic GIF choice.'}

        with self._lock:
            if version != self._page['version']:
                return 409, {'error': 'Synthetic version conflict.'}
            self._page['config'] = deepcopy(config)
            self._page['version'] += 1
            self._page['lastSavedAt'] = datetime.now(timezone.utc).isoformat()
            self._record_page('save', expectedVersion=version, published=False)
            return 200, {'success': True, 'version': self._page['version']}

    def record_preview(self, **details):
        with self._lock:
            self._events.append(details)

    def snapshot(self):
        with self._lock:
            return deepcopy({
                'introPresetId': self._page['config']['introPresetId'],
                'version': self._page['version'],
                'published': self._page['published'],
                'events': self._events,
            })

    def assert_preview_before_save(self, preset_id):
        evidence = self.snapshot()
        events = evidence['events']
        if (evidence['version'] != FIXTURE_INITIAL_VERSION or evidence['introPresetId'] != FIXTURE_INITIAL_PRESET
                or evidence['published'] or any(event['kind'] == 'save' for event in events)):
            raise AssertionError('Preview or draft selection unexpectedly saved the invitation.')
        if {'kind': 'preview', 'presetId': preset_id, 'event': EVENT_TYPE, 'status': 200} not in events:
            raise AssertionError('The Android custom tab did not open the selected sample preview.')
        for replay in (0, 1):
            if {'kind': 'gif', 'presetId': preset_id, 'replay': replay, 'status': 200} not in events:
                raise AssertionError(f'The preview did not request the GIF bytes for replay {replay}.')

    def assert_saved_and_reopened(self, preset_id):
        evidence = self.snapshot()
        saved_version = FIXTURE_INITIAL_VERSION + 1
        expected_save = {
            'kind': 'save', 'introPresetId': preset_id, 'version': saved_version,
            'expectedVersion': FIXTURE_INITIAL_VERSION, 'published': False,
        }
        events = evidence['events']
        if ([event for event in events if event['kind'] == 'save'] != [expected_save]
                or evidence['introPresetId'] != preset_id or evidence['version'] != saved_version
                or evidence['published']):
            raise AssertionError('The explicit Android save did not persist exactly one private edit.')

        restored = {'kind': 'session', 'introPresetId': preset_id, 'version': saved_version}
        refreshed = {'kind': 'dashboard', 'introPresetId': preset_id, 'version': saved_version}
        try:
            restore_index = events.index(restored, events.index(expected_save) + 1)
            events.index(refreshed, restore_index + 1)
        except ValueError as error:
            raise AssertionError('The relaunched app did not restore and fetch the saved version.') from error


class GifIntroQaApiHandler(BaseHTTPRequestHandler):
    @property
    def state(self):
        return self.server.gif_intro_qa_state

    def _json(self, status, data):
        self._respond(status, json.dumps(data, ensure_ascii=False).encode('utf-8'), 'application/json; charset=utf-8')

    def _respond(self, status, payload, content_type):
        self.send_response(status)
        self.send_header('Content-Type', content_type)
        self.send_header('Content-Length', str(len(payload)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(payload)

    def _can_use_fixture(self):
        return self.headers.get('Authorization') == f'Bearer {SESSION_TOKEN}'

    def do_POST(self):
        path = urlsplit(self.path).path.rstrip('/')
        try:
            size = int(self.headers.get('Content-Length', '0'))
            if not 0 < size <= 256_000:
                raise ValueError
            body = json.loads(self.rfile.read(size))
            if not isinstance(body, dict):
                raise ValueError
        except (UnicodeError, ValueError):
            self._json(400, {'error': 'Invalid synthetic request.'})
            return

        if path == '/api/mobile/client-editor/link-tokens/exchange' and body.get('token') == FIXTURE_LINK_TOKEN:
            self._json(200, self.state.session_response(exchange=True))
        elif path == PAGE_PATH and self._can_use_fixture():
            status, response = self.state.save(body)
            self._json(status, response)
        else:
            self._json(403, {'error': 'Synthetic request rejected.'})

    def do_GET(self):
        request = urlsplit(self.path)
        path = request.path.rstrip('/')
        query = parse_qs(request.query, keep_blank_values=True)
        if path == '/api/mobile/client-editor/music-library':
            self._json(200, {'categories': []})
        elif path == '/api/mobile/client-editor/session' and query == {'pageSlug': [FIXTURE_SLUG]} and self._can_use_fixture():
            self._json(200, self.state.session_response())
        elif path == f'{PAGE_PATH}/dashboard' and self._can_use_fixture():
            self._json(200, self.state.dashboard())
        elif path == PREVIEW_PATH.rstrip('/'):
            preset_id = query.get('preset', [''])[0]
            if query != {'preset': [preset_id], 'event': [EVENT_TYPE]} or not PRESET_ID.fullmatch(preset_id):
                self._json(400, {'error': 'Invalid synthetic sample preview.'})
                return
            self._proxy(f'{PREVIEW_PATH}?{request.query}', kind='preview', presetId=preset_id, event=EVENT_TYPE)
        elif match := ASSET_PATH.fullmatch(request.path):
            filename = match.group(1)
            if filename.endswith('.gif'):
                replay = query.get('replay', [''])[0]
                if query != {'replay': [replay]} or not replay.isascii() or not replay.isdecimal() or len(replay) > 3:
                    self._json(400, {'error': 'Invalid synthetic GIF request.'})
                    return
                preset_id = 'intro-01' if filename == 'universal-2s.gif' else filename.removesuffix('.gif')
                self._proxy(self.path, kind='gif', presetId=preset_id, replay=int(replay))
            else:
                self._proxy(self.path)
        elif request.path.startswith('/_next/static/'):
            self._proxy(self.path)
        else:
            self._json(404, {'error': 'Synthetic endpoint not found.'})

    def _proxy(self, target, **evidence):
        connection = HTTPConnection('127.0.0.1', 3000, timeout=30)
        try:
            connection.request('GET', target)
            response = connection.getresponse()
            status = response.status
            content_type = response.getheader('Content-Type', 'application/octet-stream')
            payload = response.read()
        except (OSError, HTTPException):
            self._json(502, {'error': 'Synthetic preview backend unavailable.'})
            return
        finally:
            connection.close()

        if evidence.get('kind') == 'gif' and status == 200 and not payload.startswith((b'GIF87a', b'GIF89a')):
            self._json(502, {'error': 'The preview backend did not return GIF bytes.'})
            return
        if evidence:
            self.state.record_preview(status=status, **evidence)
        self._respond(status, payload, content_type)

    def log_message(self, *_args):
        pass
