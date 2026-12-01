import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from cortes import principal

CORTES = (
    ('Electron:!1,', 'stealthPrelo', 21, ''),
    ('ping"}},required:["text"]}},', '{name:"contr', 458, ''),
    ('cessfully"};', 'case"control', 252, ''),
    ('1,I==null||I(!1)', '},[I]),XG=F.', 89, ''),
    ('NG),mI(null)', ';let Vl="";i', 87, ''),
    ('()=>{var Eb;', 'const GI=()=', 81, ''),
    ('),WI(!1))}),', 'MG=BI.onActi', 839, ''),
    ('repare",oc),', 'MG&&MG(),xc&', 171, ''),
    (',xG,Hl,FG]);', 'F.useEffect(', 24, ''),
    (',xG,Hl,FG]);', ';const Dl=Sz', 562, ''),
    ('ff]"})]})]})', ']}),r&&b.jsx', 2529, ''),
    (',J]=F.useState(""),[', ',B]=F.useSta', 1, ''),
    ('J]=F.useState(""),[,', ']=F.useState', 1, ''),
    ('),[,]=F.useState(null),[', ',S]=F.useSta', 1, ''),
    ('ate(null),[,', ']=F.useState', 1, ''),
    (',J(ul.error)', ';return}ul.s', 104, ''),
    ('rogress",VI)', ';window.addE', 326, ''),
    ('ogress",VI);', ';const II=ul', 123, ''),
    ('=>{LI&&LI(),', 'cl&&cl(),yl&', 130, ''),
)


if __name__ == '__main__':
    sys.exit(principal(sys.argv[1:], CORTES))
