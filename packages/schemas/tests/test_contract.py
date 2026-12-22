import copy, unittest
from jsonschema import ValidationError
from validate import ROOT,read,validate
class Contract(unittest.TestCase):
    def setUp(self):
        self.lib=read(ROOT/'examples/library.mof')
        self.backup=read(ROOT/'examples/personal-backup.mof')
    def reject(self,d):
        with self.assertRaises((ValueError,ValidationError)) as ctx:validate(d)
    def test_examples(self):
        for p in (ROOT/'examples').glob('*.mof'):
            with self.subTest(p=p):read(p)
    def test_repeated_media_allowed(self):
        self.assertEqual(self.lib['playlists'][0]['items'][0]['mediaId'],self.lib['playlists'][0]['items'][2]['mediaId'])
    def test_dangling_reference(self):
        self.lib['playlists'][0]['items'][0]['mediaId']='unknown';self.reject(self.lib)
    def test_duplicate_media_id(self):
        self.lib['media'].append(copy.deepcopy(self.lib['media'][0]));self.reject(self.lib)
    def test_duplicate_occurrence(self):
        self.lib['playlists'][0]['items'].append(copy.deepcopy(self.lib['playlists'][0]['items'][0]));self.reject(self.lib)
    def test_private_note(self):
        self.lib['media'][0]['notesPrivate']='Secret';self.reject(self.lib)
    def test_private_interaction(self):
        self.lib['interactions']=[];self.reject(self.lib)
    def test_local_file_public(self):
        self.lib['media'][0]['source']={'provider':'local','fileRef':'f1','displayName':'audio.mp3'};self.reject(self.lib)
    def test_js_url(self):
        self.lib['media'][0]['source']['url']='javascript:alert(1)';self.reject(self.lib)
    def test_url_credentials(self):
        self.lib['media'][0]['source']['url']='https://a:b@example.org/video';self.reject(self.lib)
    def test_token_url(self):
        self.lib['media'][0]['source']['url']='https://example.org/video?access_token=secret';self.reject(self.lib)
    def test_unknown_version(self):
        self.lib['schemaVersion']='2.0';self.reject(self.lib)
    def test_raw_css(self):
        self.lib['library']['theme']['css']='body{}';self.reject(self.lib)
    def test_bad_date(self):
        self.lib['updatedAt']='2026-99-99T10:00:00Z';self.reject(self.lib)
    def test_branding_accepted(self):
        self.lib['library']['branding']={'accent':'#336699','logoUrl':'https://example.org/logo.png','backgroundUrl':'https://example.org/fond.jpg'};validate(self.lib)
    def test_branding_bad_accent(self):
        self.lib['library']['branding']={'accent':'rouge'};self.reject(self.lib)
    def test_branding_http_logo(self):
        self.lib['library']['branding']={'logoUrl':'http://example.org/logo.png'};self.reject(self.lib)
    def test_branding_unknown_field(self):
        self.lib['playlists'][0]['branding']={'font':'Comic Sans'};self.reject(self.lib)
    def test_wrong_membership(self):
        self.backup['libraries'][0]['mediaIds'].remove('m1');self.reject(self.backup)
    def test_smart_empty(self):
        self.backup['libraries'][0]['playlists'][1]['filter']={};self.reject(self.backup)
    def test_bad_vote(self):
        self.backup['interactions'][0]['vote']=9;self.reject(self.backup)
    def test_secret_unknown_property(self):
        self.backup['accessToken']='x';self.reject(self.backup)
if __name__=='__main__':unittest.main(verbosity=2)
