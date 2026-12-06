# Writes <name>.code beside each <name>.xml: base64url(zlib level 9), like PoB.
import base64, pathlib, zlib
here = pathlib.Path(__file__).parent
for xml in sorted(here.glob('*.xml')):
    code = base64.urlsafe_b64encode(zlib.compress(xml.read_bytes(), 9)).decode()
    xml.with_suffix('.code').write_text(code + '\n')
    print(xml.with_suffix('.code').name)
