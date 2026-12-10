import pathlib
import sys
from typing import NamedTuple

COMPONENTE = 'const uX=({isOpen:I,onClose:l,initialSection:G="general",license:c,onLicenseUpdated:d})=>{'
INICIO = 'return I?b.jsxs("div",{className:"fixed inset-0 z-[200] flex items-center justify-center bg-black/85'
FIM = '}):null}'
SINAL_DOS_AJUSTES_ANTIGOS = 'children:"Central de Controle"'
ESC_DOS_AJUSTES = (
    'F.useEffect(()=>{if(!I)return;const pEscAjustes=pE=>{pE.key==="Escape"&&l()};'
    'return window.addEventListener("keydown",pEscAjustes),()=>window.removeEventListener("keydown",pEscAjustes)},[I,l]);'
)

NOME_DA_ABA = 'WI==="license"?"NÚCLEO PRO":WI==="youtube"?"Automação do YouTube":WI'
NOME_DO_ARQUIVO = '{0}.split("\\\\").pop()||{0}.split("/").pop()'
LINK = 'b.jsx("a",{{href:"#",onClick:WI=>{{WI.preventDefault(),ol.invoke("open-external-url","{0}")}},children:"{1}"}})'

TOPO = (
    'b.jsxs("header",{className:"topo",children:['
    'b.jsxs("div",{className:"topo-esquerda",children:['
    'b.jsx("button",{type:"button",className:"pilula",onClick:()=>{XG(),l()},title:"Voltar",children:"← Painel"}),'
    'b.jsxs("div",{className:"marca",children:[b.jsx("img",{className:"glifo",src:"marca.svg",alt:""}),b.jsx("b",{children:"Encenario"})]})]}),'
    'b.jsx("div",{className:"topo-direita",children:b.jsx("button",{type:"button",className:"pilula",onClick:l,children:"Sair"})})]})'
)

LOMBADA = (
    'b.jsxs("section",{className:"lombada",children:['
    'b.jsx("div",{className:"arte arte-glifo"}),'
    'b.jsx("p",{className:"olho",children:"Central de Controle"}),'
    'b.jsx("h1",{children:"Ajustes"}),'
    'b.jsx("p",{className:"faz",children:"Configuração do Encenario"}),'
    'b.jsx("ul",{className:"abas w-full",children:["general","api","license","youtube","about"].map(WI=>b.jsx("li",{children:'
    'b.jsxs("button",{type:"button",onClick:()=>{XG(),a(WI)},"aria-pressed":e===WI,children:['
    'b.jsx("span",{children:' + NOME_DA_ABA + '}),b.jsx("span",{className:"seta",children:"→"})]})},WI))})]})'
)

ABA_GERAL = (
    'e==="general"&&b.jsxs("section",{className:"passo solo",children:[b.jsx("span",{className:"n",children:"01"}),'
    'b.jsx("h2",{children:"Perfil Principal"}),'
    'b.jsxs("dl",{className:"dados corpo",children:['
    'b.jsxs("div",{children:[b.jsx("dt",{children:"Compilação da Plataforma"}),b.jsxs("dd",{children:["v",Bl||"1.11.0"]})]}),'
    'b.jsxs("div",{children:[b.jsx("dt",{children:"Kernel do Host"}),b.jsx("dd",{children:((Wc=EI==null?void 0:EI.os)==null?void 0:Wc.platform)||"WINDOWS_NT"})]})]})]})'
)

ABA_API = (
    'e==="api"&&b.jsxs("div",{className:"aba-corpo",children:['
    'b.jsx("div",{className:"rolo",children:b.jsxs("section",{className:"passo",children:[b.jsx("span",{className:"n",children:"01"}),b.jsxs("div",{children:['
    'b.jsx("h2",{children:"Chaves de Segurança"}),b.jsx("p",{className:"faz",children:"Endpoints neurais provisionados"}),'
    'b.jsx("div",{className:"corpo",children:b.jsxs("label",{children:[b.jsx("span",{className:"rotulo",children:"Chave do Motor Gemini"}),'
    'b.jsx("input",{type:"password",value:W,onChange:WI=>N(WI.target.value),placeholder:"PROVISIONED_ENDPOINT",className:"campo mono"})]})})]})]})}),'
    'b.jsx("button",{type:"button",onClick:fG,disabled:II,className:"acao",children:II?"Synchronizing...":"Atualizar Registros"})]})'
)

ABA_NUCLEO = (
    'e==="license"&&b.jsx("div",{className:"rolo",children:b.jsxs("section",{className:"passo",children:[b.jsx("span",{className:"n",children:"01"}),b.jsxs("div",{children:['
    'b.jsx("h2",{children:"Encenario — macOS local"}),'
    'b.jsx("p",{className:"faz",children:"Esta versão local não exige chave de ativação. As funções estão disponíveis; configure suas próprias contas e chaves de IA nos respectivos painéis."})]})]})})'
)

GUIA_DO_YOUTUBE = (
    'b.jsxs("details",{className:"mais",children:[b.jsx("summary",{children:"Setup Guide / Tareeqa"}),'
    'b.jsxs("div",{className:"lista corpo",children:['
    'b.jsxs("p",{children:[b.jsx("strong",{children:"1. Chave de API do Gemini:"})," Go to ",'
    + LINK.format('https://aistudio.google.com/apikey', 'aistudio.google.com/apikey') +
    '," to get your free key. (Yeh key Encenario ko video ka title aur description likhne mein madad karti hai)."]}),'
    'b.jsx("p",{children:b.jsx("strong",{children:"2. Configuração da API do YouTube (client_secret.json):"})}),'
    'b.jsxs("ul",{children:['
    'b.jsxs("li",{children:["Go to ",' + LINK.format('https://console.cloud.google.com/', 'Google Cloud Console') + '," and create a ",b.jsx("strong",{children:"Novo Projeto"}),"."]}),'
    'b.jsxs("li",{children:["Go to ",b.jsx("strong",{children:"APIs e Serviços > Biblioteca"})," and enable ",b.jsx("strong",{children:"YouTube Data API v3"}),"."]}),'
    'b.jsxs("li",{children:["Go to ",b.jsx("strong",{children:"Tela de consentimento OAuth"}),", select ",b.jsx("strong",{children:"Externo"}),", and fill in your email. Under ",b.jsx("strong",{children:"Usuários de teste"}),", adicione seu e-mail do Gmail do YouTube! (Sem isso o upload vai falhar)."]}),'
    'b.jsxs("li",{children:["Go to ",b.jsx("strong",{children:"Credenciais"})," > ",b.jsx("strong",{children:"Criar Credenciais"})," > ",b.jsx("strong",{children:"ID do cliente OAuth"}),"."]}),'
    'b.jsxs("li",{children:["Select ",b.jsx("strong",{children:"App de desktop"}),", click Create, and then click ",b.jsx("strong",{children:"Baixar JSON"}),"."]})]}),'
    'b.jsxs("p",{children:[b.jsx("strong",{children:"3. Etapa Final:"})," Open the downloaded JSON file in Notepad, copy all the text, and paste it into the large box below. (Jo file download hui hai uska sara text neechay walay dabbe mein paste kar dein aur save dabayen)."]})]})]})'
)


class EscolhaDeArquivo(NamedTuple):
    rotulo: str
    valor: str
    definir: str
    tipo: str
    texto_do_botao: str
    nota: str

    def marcacao(self):
        nome = NOME_DO_ARQUIVO.format(self.valor)
        return (
            'b.jsxs("div",{children:[b.jsx("span",{className:"rotulo",children:"' + self.rotulo + '"}),'
            + self.valor + '?b.jsxs("div",{className:"arquivo-escolhido",children:[b.jsx("span",{className:"dado",title:' + self.valor + ',children:' + nome + '}),'
            'b.jsx("button",{type:"button",className:"pilula",onClick:()=>' + self.definir + '(""),"aria-label":"Tirar",children:b.jsx(GG,{size:12})})]})'
            ':b.jsx("div",{className:"pilulas",children:b.jsx("button",{type:"button",className:"pilula",onClick:async()=>{const WI=await ol.invoke("select-media-file","' + self.tipo + '");WI&&' + self.definir + '(WI)},children:"' + self.texto_do_botao + '"})}),'
            'b.jsx("p",{className:"faz nota",children:"' + self.nota + '"})]})'
        )


ABA_YOUTUBE = (
    'e==="youtube"&&b.jsxs("div",{className:"aba-corpo",children:[b.jsxs("div",{className:"rolo",children:['
    'b.jsxs("section",{className:"passo",children:[b.jsx("span",{className:"n",children:"01"}),b.jsxs("div",{children:['
    'b.jsx("h2",{children:"Automação do YouTube"}),b.jsx("p",{className:"faz",children:"Configurar Chaves de API de Upload Automático"}),'
    'b.jsxs("div",{className:"corpo",children:['
    'b.jsxs("label",{children:[b.jsx("span",{className:"rotulo",children:"Chave de API do Gemini"}),'
    'b.jsx("input",{type:"password",value:Q,onChange:WI=>g(WI.target.value),placeholder:"Digite sua Chave de API do Gemini...",className:"campo mono"}),'
    'b.jsx("span",{className:"faz nota",children:"Usado pelo pipeline Python para gerar títulos e descrições."})]}),'
    'b.jsxs("label",{children:[b.jsx("span",{className:"rotulo",children:"Google Cloud client_secret.json"}),'
    'b.jsx("textarea",{value:v,onChange:WI=>E(WI.target.value),placeholder:"Cole aqui o conteúdo JSON bruto do client_secret.json...",rows:3,className:"campo mono"}),'
    'b.jsx("span",{className:"faz nota",children:"Necessário para acesso à API de Dados do YouTube via OAuth2."})]}),'
    + GUIA_DO_YOUTUBE + ']})]})]}),'
    'b.jsxs("section",{className:"passo",children:[b.jsx("span",{className:"n",children:"02"}),b.jsx("div",{children:'
    'b.jsxs("div",{className:"corpo grade2",children:['
    + EscolhaDeArquivo('Vídeo de Destino', 'C', 'y', 'video', 'Escolher Vídeo', 'Se definido, o Encenario fará upload deste vídeo específico na próxima vez.').marcacao() + ','
    + EscolhaDeArquivo('Miniatura Personalizada', 'J', 'A', 'image', 'Escolher Miniatura', 'Imagem personalizada opcional para o vídeo selecionado.').marcacao() + ']})})]})]}),'
    'b.jsxs("div",{className:"acoes",children:['
    'b.jsxs("button",{type:"button",className:"acao",onClick:async()=>{XG(),ol.invoke("run-youtube-pipeline",{videoPath:C,thumbnailPath:J}),M({type:"success",text:"Pipeline iniciado! Veja o terminal para acompanhar."}),setTimeout(()=>M(null),3e3)},'
    'children:[b.jsx("span",{children:"INICIAR UPLOAD DO YOUTUBE AGORA"}),b.jsx("span",{className:"seta",children:"→"})]}),'
    'b.jsxs("button",{type:"button",className:"acao segunda",disabled:II,onClick:async()=>{XG(),cl(!0);try{const WI=await ol.invoke("save-youtube-settings",{geminiKey:Q,clientSecret:v,selectedVideoPath:C,selectedThumbnailPath:J});'
    'WI&&WI.success?M({type:"success",text:"Ajustes do YouTube salvos com segurança!"}):M({type:"error",text:(WI==null?void 0:WI.error)||"Falha ao salvar as configurações."})}catch(WI){M({type:"error",text:`Error: ${WI.message}`})}cl(!1)},'
    'children:[b.jsx("span",{children:II?"Saving...":"Salvar Configuração do YouTube"}),b.jsx("span",{className:"seta",children:"→"})]})]})]})'
)

REDES = ''.join(
    ('' if indice == 0 else ',') + 'b.jsx("a",{href:"#",className:"pilula",children:b.jsx(' + icone + ',{size:16})})'
    for indice, icone in enumerate(('Jr', 'zr', 'xr', 'Lr', 'Cr'))
)

ABA_SOBRE = (
    'e==="about"&&b.jsx("div",{className:"rolo",children:b.jsxs("section",{className:"passo",children:[b.jsx("span",{className:"n",children:"01"}),b.jsxs("div",{children:['
    'b.jsxs("div",{className:"cabeca",children:[b.jsx("h2",{className:"nome-do-app uppercase",children:"Encenario"}),b.jsxs("span",{className:"dado",children:["v",Bl||"1.11.0"]})]}),'
    'b.jsxs("dl",{className:"dados corpo",children:['
    'b.jsxs("div",{children:[b.jsx("dt",{children:"Status do Host"}),b.jsx("dd",{children:"Ativo"})]}),'
    'b.jsxs("div",{children:[b.jsx("dt",{children:"Interface"}),b.jsx("dd",{children:"SYRA_V2"})]})]}),'
    'b.jsx("div",{className:"pilulas corpo",children:[' + REDES + ']})]})]})})'
)

CORPO = (
    'return I?b.jsxs(b.Fragment,{children:[b.jsx("div",{className:"encenario-veu",onClick:l}),'
    'b.jsxs("div",{className:"encenario palco-aberto solta tela-dos-ajustes",role:"dialog","aria-label":"Ajustes",children:['
    + TOPO + ','
    'b.jsxs("main",{className:"cena",children:[' + LOMBADA + ','
    'b.jsxs("section",{className:"ficha",children:['
    + ABA_GERAL + ',' + ABA_API + ',' + ABA_NUCLEO + ',' + ABA_YOUTUBE + ',' + ABA_SOBRE + ']})]}),'
    'b.jsx("footer",{className:"rodape",children:yl&&b.jsx("span",{className:`aviso visivel empurra ${yl.type==="error"?"aviso-erro":""}`,role:"status",children:yl.text})})]})]}):null'
)


class Falha(ValueError):
    pass


def exigir_uma_vez(texto, trecho, o_que):
    achados = texto.count(trecho)
    if achados != 1:
        raise Falha(f'esperava 1 {o_que} e achei {achados}: {trecho}')


def trocar_os_ajustes(texto):
    exigir_uma_vez(texto, COMPONENTE, 'componente dos Ajustes')
    exigir_uma_vez(texto, INICIO, 'início da tela dos Ajustes')
    componente = texto.index(COMPONENTE)
    inicio = texto.index(INICIO)
    if inicio < componente:
        raise Falha('a tela dos Ajustes não está dentro do componente dos Ajustes')
    fim = texto.find(FIM, inicio)
    if fim < 0:
        raise Falha(f'a tela dos Ajustes não termina em "{FIM}"')
    if texto[inicio:fim].count(SINAL_DOS_AJUSTES_ANTIGOS) != 1:
        raise Falha(f'a tela dos Ajustes não é a de hoje: falta {SINAL_DOS_AJUSTES_ANTIGOS}')
    return texto[:inicio] + ESC_DOS_AJUSTES + CORPO + texto[fim + len(FIM) - 1:]


def principal(argumentos):
    if len(argumentos) != 1:
        print('uso: ajustes.py <bundle.js>', file=sys.stderr)
        return 2
    bundle = pathlib.Path(argumentos[0])
    try:
        texto = trocar_os_ajustes(bundle.read_bytes().decode('utf-8'))
    except Falha as erro:
        print(erro, file=sys.stderr)
        return 1
    bundle.write_bytes(texto.encode('utf-8'))
    return 0


if __name__ == '__main__':
    sys.exit(principal(sys.argv[1:]))
