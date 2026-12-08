"""Generate tests/fixture.xlsx: a small synthetic checkup sheet in the same layout
as the real medical-records file. Python stdlib only.  Run: python3 tests/make_fixture.py"""
import os
import zipfile
from xml.sax.saxutils import escape

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fixture.xlsx')

# Style indexes into cellXfs below: 0 general, 1 date (14), 2 percent (10)
DATE, PCT, INLINE = 'date', 'pct', 'inline'

# Each row: list of cells for columns A..F. A cell is None, a str, a number,
# or a (value, kind) tuple.
ROWS = [
    ['Remarks', None, 'Clinic A', None, 'Started diet', None],
    ['Age', None, 50, 45, 30, None],
    ['Date', 'Baseline', (46200, DATE), (45500, DATE), (39000, DATE), None],
    ['Weight', None, 72, 70, None, 99],
    ['DIABETIC SCREENING'],
    ['Blood Glucose', '3.9 - 6.0', 5.2, 4.6000000000000005, 6.5],
    ['HBA1C', '< 5.7', (0.051, PCT), (0.056, PCT)],
    ['RENAL'],
    ['eGFR', '> 90', '> 90', 80],
    ['LIPID'],
    ['LDL-C', '< 2.56', 3.9, 3.2, 2.6],
    ['ApoB (Estimates)', None, 2.9, 2.7],
    ['Hepatitis B Antibody', 'Reactive', 'Reactive', None, ('Non-Reactive', INLINE)],
    ['Hepatitis B Antibody Titre', '> 10', 450, '> 1000', 0],
    ['SCAN'],
    ['Coronary Calcium Scan', 0, None, 0],
]

strings = []


def sidx(s):
    if s not in strings:
        strings.append(s)
    return strings.index(s)


def cell_xml(ref, cell):
    if cell is None:
        return ''
    kind = None
    if isinstance(cell, tuple):
        cell, kind = cell
    style = {DATE: ' s="1"', PCT: ' s="2"'}.get(kind, '')
    if kind == INLINE:
        return f'<c r="{ref}" t="inlineStr"><is><t>{escape(cell)}</t></is></c>'
    if isinstance(cell, str):
        return f'<c r="{ref}" t="s"{style}><v>{sidx(cell)}</v></c>'
    return f'<c r="{ref}"{style}><v>{repr(cell)}</v></c>'


rows_xml = []
for r, row in enumerate(ROWS, start=1):
    cells = ''.join(cell_xml(f'{"ABCDEF"[c]}{r}', v) for c, v in enumerate(row))
    rows_xml.append(f'<row r="{r}">{cells}</row>')

sheet = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
         '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
         f'<sheetData>{"".join(rows_xml)}</sheetData></worksheet>')

shared = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
          f'<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="{len(strings)}" uniqueCount="{len(strings)}">'
          + ''.join(f'<si><t>{escape(s)}</t></si>' for s in strings) + '</sst>')

styles = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
          '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
          '<numFmts count="1"><numFmt numFmtId="164" formatCode="0.0"/></numFmts>'
          '<cellXfs count="3"><xf numFmtId="0"/><xf numFmtId="14" applyNumberFormat="1"/>'
          '<xf numFmtId="10" applyNumberFormat="1"/></cellXfs></styleSheet>')

workbook = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
            'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
            '<sheets><sheet name="Test - Medical Checkup" sheetId="1" r:id="rId1"/></sheets></workbook>')

wb_rels = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
           '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
           '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
           '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>'
           '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>'
           '</Relationships>')

rels = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
        '</Relationships>')

content_types = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                 '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                 '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
                 '<Default Extension="xml" ContentType="application/xml"/>'
                 '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
                 '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
                 '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
                 '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>'
                 '</Types>')

with zipfile.ZipFile(OUT, 'w', zipfile.ZIP_DEFLATED) as z:
    z.writestr('[Content_Types].xml', content_types)
    z.writestr('_rels/.rels', rels)
    z.writestr('xl/workbook.xml', workbook)
    z.writestr('xl/_rels/workbook.xml.rels', wb_rels)
    z.writestr('xl/styles.xml', styles)
    z.writestr('xl/sharedStrings.xml', shared)
    z.writestr('xl/worksheets/sheet1.xml', sheet)
print('wrote', OUT)
