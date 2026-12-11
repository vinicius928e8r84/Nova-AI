import pathlib
import sys

INICIO = 'EQ=({onFinished:I})=>{'
FIM = '};var Rm={exports:{}}'
SINAL_DA_ABERTURA_ANTIGA = 'children:"CARGA.SISTEMA"'
DURACAO_EM_MS = 1600
CORPO = (
    'const[l,G]=F.useState("");'
    'F.useEffect(()=>{let c=!0;'
    f'const d=setTimeout(()=>{{I&&I()}},{DURACAO_EM_MS});'
    'return Promise.resolve().then(()=>window.electronAPI.invoke("get-app-version"))'
    '.then(e=>{c&&typeof e=="string"&&G(e)}).catch(()=>{}),()=>{c=!1,clearTimeout(d)}},[]);'
    'return b.jsxs("div",{id:"abertura",className:"encenario",children:['
    'b.jsx("i",{className:"ab-linha"}),'
    'b.jsxs("div",{className:"ab-centro",children:['
    'b.jsxs("div",{className:"ab-nome",children:['
    'b.jsx("img",{className:"glifo",src:"marca.svg",alt:""}),'
    'b.jsx("span",{children:"Encenario"})]}),'
    'b.jsxs("div",{className:"ab-lados",children:['
    'b.jsx("span",{className:"lado-video",children:"vídeo por IA"}),'
    'b.jsx("span",{className:"lado-camera",children:"câmera do iPhone"})]})]}),'
    'b.jsx("span",{className:"ab-versao",children:l&&`versão ${l}`})]})'
)


class Falha(ValueError):
    pass


def limites_do_corpo(texto):
    achados = texto.count(INICIO)
    if achados != 1:
        raise Falha(f'esperava 1 componente da abertura e achei {achados}: {INICIO}')
    inicio = texto.index(INICIO) + len(INICIO)
    fim = texto.find(FIM, inicio)
    if fim < 0:
        raise Falha(f'o componente da abertura não termina em "{FIM}"')
    return inicio, fim


def trocar_a_abertura(texto):
    inicio, fim = limites_do_corpo(texto)
    sinais = texto[inicio:fim].count(SINAL_DA_ABERTURA_ANTIGA)
    if sinais != 1:
        raise Falha(f'o corpo do componente da abertura não é o de hoje: esperava 1 {SINAL_DA_ABERTURA_ANTIGA} e achei {sinais}')
    return texto[:inicio] + CORPO + texto[fim:]


def principal(argumentos):
    if len(argumentos) != 1:
        print('uso: abertura.py <bundle.js>', file=sys.stderr)
        return 2
    bundle = pathlib.Path(argumentos[0])
    try:
        texto = trocar_a_abertura(bundle.read_bytes().decode('utf-8'))
    except Falha as erro:
        print(erro, file=sys.stderr)
        return 1
    bundle.write_bytes(texto.encode('utf-8'))
    return 0


if __name__ == '__main__':
    sys.exit(principal(sys.argv[1:]))
