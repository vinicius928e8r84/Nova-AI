import pathlib
import sys
from typing import NamedTuple

INICIO_DO_BLOCO = 'b.jsxs("header",{className:"h-14 flex items-center justify-between px-3 sm:px-8'
INICIO_DA_BARRA_DE_BAIXO = 'b.jsxs("nav",{className:"md:hidden h-14'
SINAL_DO_PAINEL_ANTIGO = 'children:"TODOS OS RECURSOS DESBLOQUEADOS"'
LUGAR_DO_COMPONENTE = 'function ZII(){'


class Ferramenta(NamedTuple):
    nome: str
    faz: str
    dentro: tuple
    abrir: str
    ligada: str = ''


def linha(ferramenta):
    itens = ','.join(f'"{item}"' for item in ferramenta.dentro)
    ligada = f',ligada:I.{ferramenta.ligada}' if ferramenta.ligada else ''
    return f'{{nome:"{ferramenta.nome}",faz:"{ferramenta.faz}",dentro:[{itens}],abrir:I.{ferramenta.abrir}{ligada}}}'


LINHAS_DO_VIDEO = ','.join(linha(ferramenta) for ferramenta in (
    Ferramenta('Criar vídeo com IA', 'O roteiro vira vídeo narrado, pronto para publicar.',
               ('Criador de IA', 'Foto → Vídeo', 'Recortador Seguro', 'Mesclador de Vídeos'), 'criarVideo'),
    Ferramenta('Encenario Studio', 'Gerador de vídeo por IA numa janela própria.',
               ('Janela do gerador (Nova Pro Core)',), 'abrirStudio'),
))
LINHAS_DA_CAMERA = ','.join(linha(ferramenta) for ferramenta in (
    Ferramenta('Câmera Falsa', 'Um vídeo ou foto entra no lugar da câmera.',
               ('Enviar vídeo', 'Controles ao vivo', 'Webcam do PC', 'Leitura por QR no celular'), 'abrirCameraFalsa', 'cameraLigada'),
    Ferramenta('Ponte de Câmera ao Vivo', 'A câmera vai do celular para o PC e do PC para o celular.',
               ('Celular → PC', 'PC → Celular', 'Wi-Fi local direto'), 'abrirPonte'),
    Ferramenta('Controle do Celular', 'iPhone e Android na mão: toque, apps, identidade e câmera.',
               ('Dispositivos', 'Controles', 'Aplicativos', 'Navegador', 'Identidade simulada', 'Sequestro de câmera'), 'abrirControle'),
))


def palco(cena, olho, titulo, linhas):
    classe, arte = cena
    primeira, segunda = titulo
    quatro = ','.join(['b.jsx("i",{})'] * 4)
    return (
        f'b.jsxs("section",{{className:"palco {classe}",children:['
        f'b.jsxs("div",{{className:"arte {arte}",children:[{quatro}]}}),'
        f'b.jsx("p",{{className:"olho",children:"{olho}"}}),'
        f'b.jsxs("p",{{className:"titulo",children:["{primeira}",b.jsx("br",{{}}),"{segunda}"]}}),'
        f'b.jsx("ul",{{className:"entradas",children:[{linhas}].map(d)}})]}})'
    )


COMPONENTE = (
    'const PainelDoEncenario=I=>{'
    'const[l,G]=F.useState("");'
    'F.useEffect(()=>{let c=!0;'
    'Promise.resolve().then(()=>window.electronAPI.invoke("get-app-version"))'
    '.then(e=>{c&&typeof e=="string"&&G(e)}).catch(()=>{});return()=>{c=!1}},[]);'
    'const d=e=>b.jsx("li",{children:b.jsxs("button",{type:"button",className:"entrada",onClick:e.abrir,children:['
    'b.jsxs("span",{className:"e-nome",children:[e.nome,e.ligada?b.jsx("span",{className:"no-ar",children:"Ligada"}):null]}),'
    'b.jsx("span",{className:"e-faz",children:e.faz}),'
    'b.jsx("span",{className:"e-dentro",children:e.dentro.join("  ·  ")}),'
    'b.jsx("span",{className:"seta",children:"→"})]})},e.nome);'
    'return b.jsxs("div",{id:"painel",className:"encenario",children:['
    'b.jsxs("header",{className:"topo",children:['
    'b.jsxs("div",{className:"marca",children:[b.jsx("img",{className:"glifo",src:"marca.svg",alt:""}),b.jsx("b",{children:"Encenario"})]}),'
    'b.jsxs("div",{className:"topo-direita",children:['
    'b.jsx("span",{className:"versao",children:l}),'
    'b.jsxs("button",{type:"button",onClick:I.abrirAjustes,className:"hidden md:flex py-3 px-4 items-center ajustes",'
    'children:[b.jsx(ea,{size:15}),"Ajustes"]}),'
    'b.jsx("button",{type:"button",onClick:I.abrirAjustes,className:"md:hidden ajustes",title:"Ajustes",children:b.jsx(ea,{size:15})})]})]}),'
    'b.jsxs("main",{className:"palcos",children:['
    + palco(('palco-video', 'arte-quadros'), '01 · Vídeo por IA', ('Criar', 'vídeo'), LINHAS_DO_VIDEO) + ','
    + palco(('palco-camera', 'arte-lente'), '02 · Câmera do iPhone', ('Câmera', 'do iPhone'), LINHAS_DA_CAMERA) +
    ']}),'
    'b.jsxs("footer",{className:"outras",children:['
    'b.jsx("span",{className:"outras-titulo",children:"Também no app"}),'
    'b.jsx("button",{type:"button",onClick:I.abrirFazenda,children:"Fazenda de Navegadores"})]})]})};'
)

CHAMADA = (
    'b.jsx(PainelDoEncenario,{'
    'criarVideo:()=>{oG(),B(!0)},'
    'abrirStudio:()=>iI("Nova Studio",()=>Kl(!0)),'
    'abrirCameraFalsa:()=>iI("Spoof Cam",()=>TI(!0)),'
    'abrirPonte:()=>{oG(),J(!0)},'
    'abrirControle:()=>{oG(),C(!0)},'
    'abrirFazenda:()=>{oG(),Q(!0)},'
    'abrirAjustes:()=>{oG(),vl(!0)},'
    'cameraLigada:Ll}),'
)


class Falha(ValueError):
    pass


def exigir_um(texto, trecho, nome):
    achados = texto.count(trecho)
    if achados != 1:
        raise Falha(f'esperava 1 {nome} e achei {achados}: {trecho}')


def limites_do_bloco(texto):
    exigir_um(texto, INICIO_DO_BLOCO, 'cabeçalho do painel')
    exigir_um(texto, INICIO_DA_BARRA_DE_BAIXO, 'barra de baixo do celular')
    inicio = texto.index(INICIO_DO_BLOCO)
    fim = texto.index(INICIO_DA_BARRA_DE_BAIXO)
    if fim < inicio:
        raise Falha('a barra de baixo do celular vem antes do cabeçalho do painel')
    return inicio, fim


def trocar_o_painel(texto):
    exigir_um(texto, LUGAR_DO_COMPONENTE, 'componente da janela principal')
    inicio, fim = limites_do_bloco(texto)
    if texto[inicio:fim].count(SINAL_DO_PAINEL_ANTIGO) != 1:
        raise Falha(f'o bloco entre o cabeçalho e a barra de baixo não é o painel de hoje: falta {SINAL_DO_PAINEL_ANTIGO}')
    texto = texto[:inicio] + CHAMADA + texto[fim:]
    lugar = texto.index(LUGAR_DO_COMPONENTE)
    return texto[:lugar] + COMPONENTE + texto[lugar:]


def principal(argumentos):
    if len(argumentos) != 1:
        print('uso: painel.py <bundle.js>', file=sys.stderr)
        return 2
    bundle = pathlib.Path(argumentos[0])
    try:
        texto = trocar_o_painel(bundle.read_bytes().decode('utf-8'))
    except Falha as erro:
        print(erro, file=sys.stderr)
        return 1
    bundle.write_bytes(texto.encode('utf-8'))
    return 0


if __name__ == '__main__':
    sys.exit(principal(sys.argv[1:]))
