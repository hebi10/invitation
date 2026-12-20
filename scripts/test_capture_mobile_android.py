"""Exercise Expo Go menu handling without starting an emulator or a server."""
import importlib.util
from pathlib import Path
from subprocess import CompletedProcess
import unittest
from unittest.mock import patch
import xml.etree.ElementTree as ET

SPEC = importlib.util.spec_from_file_location(
    'capture', Path(__file__).with_name('capture-mobile-android.py'))
capture = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(capture)


def screen(*labels, package=capture.PACKAGE):
    tree = ET.Element('hierarchy')
    for text in labels:
        ET.SubElement(tree, 'node', package=package, text=text)
    return tree


MENU = ('SDK version: 55.0.0', 'Reload', 'Go home', 'Toggle performance monitor', 'Open DevTools')


class ExpoMenuTests(unittest.TestCase):
    def setUp(self):
        capture.TOOLS_BUTTON_PENDING = False
        self.adb = self.enterContext(patch.object(capture, 'adb'))

    def test_small_screen_menu_after_cold_launch(self):
        # Only the top of the developer sheet was visible on the 320dp runner.
        tree = screen()
        sheet = ET.SubElement(tree, 'node', package=capture.PACKAGE)
        sheet.extend(screen(*MENU))
        close = ET.SubElement(sheet, 'node', package=capture.PACKAGE, clickable='true',
                              enabled='true', bounds='[1224,1399][1440,1615]')
        ET.SubElement(close, 'node', {'class': 'android.widget.Button'})
        self.assertTrue(capture.dismiss_expo_dialog(tree))
        self.adb.assert_called_once_with('shell', 'input', 'tap', '1332', '1507')

    def test_app_and_other_packages_are_untouched(self):
        for tree in [screen('설정', '화면 설정'), screen('Reload', 'Go home'),
                     screen(*MENU, package='android')]:
            self.assertFalse(capture.dismiss_expo_dialog(tree))
        self.adb.assert_not_called()

    def test_offscreen_tools_switch_only_after_opening_the_floating_button(self):
        capture.TOOLS_BUTTON_PENDING = True
        menu = screen(*MENU)
        ET.SubElement(menu, 'node', package=capture.PACKAGE, scrollable='true',
                      bounds='[0,1767][1440,3120]')
        self.assertTrue(capture.dismiss_expo_dialog(menu))
        self.assertEqual(self.adb.call_args.args[:3], ('shell', 'input', 'swipe'))
        scrolled = screen('SDK version: 55.0.0', 'Open DevTools', 'Tools button')
        scrolled[-1].set('bounds', '[100,2100][1200,2300]')
        self.assertTrue(capture.dismiss_expo_dialog(scrolled))
        self.assertEqual(self.adb.call_args.args[:3], ('shell', 'input', 'tap'))
        self.assertFalse(capture.TOOLS_BUTTON_PENDING)
        self.assertTrue(capture.dismiss_expo_dialog(scrolled))
        self.assertEqual(self.adb.call_args.args[-1], 'KEYCODE_BACK')

    def test_app_errors_are_not_dismissed(self):
        with patch.object(capture, 'hierarchy', return_value=(screen(*MENU, 'Uncaught Error'), '')):
            with self.assertRaisesRegex(RuntimeError, '앱 오류'):
                capture.wait_screen('settings', 'settings', ['화면 설정'], launch=False)
        self.adb.assert_not_called()

    def test_failed_dump_does_not_read_a_previous_screens_xml(self):
        self.adb.side_effect = [
            CompletedProcess([], 0, b'', b'ERROR: could not get idle state.'),
            CompletedProcess([], 0, b'<hierarchy><node text="previous"/></hierarchy>', b''),
        ]
        with self.assertRaisesRegex(ET.ParseError, 'uiautomator'):
            capture.hierarchy()
        self.assertEqual(self.adb.call_count, 1)

    def test_successful_dump_reads_the_current_screen(self):
        self.adb.side_effect = [
            CompletedProcess([], 0, b'UI hierchary dumped to: /sdcard/mobile-capture.xml\n', b''),
            CompletedProcess([], 0, b'<hierarchy><node text="current"/></hierarchy>', b''),
        ]
        tree, _ = capture.hierarchy()
        self.assertEqual(tree[0].get('text'), 'current')

    def test_first_density_change_does_not_relaunch_the_loading_fixture(self):
        self.adb.return_value.stdout = b'Physical size: 1440x3120'
        with patch.object(capture.time, 'sleep'), patch.object(
            capture, 'wait_screen', side_effect=RuntimeError('first screen')
        ) as wait:
            with self.assertRaisesRegex(RuntimeError, 'first screen'):
                capture.capture_responsive_views()
        actions = [call.args for call in self.adb.call_args_list]
        self.assertEqual(actions[1], ('shell', 'am', 'force-stop', capture.PACKAGE))
        self.assertEqual(actions[2], ('shell', 'wm', 'density', '720'))
        wait.assert_called_once_with('layout-320-preview', 'design-check-modals?kind=preview',
                                     ['청첩장 보내기', '미리보기', '선택한 디자인, 기본형'])
        self.assertEqual(actions[-1], ('shell', 'wm', 'density', 'reset'))
