# Protótipo — as demais telas, no visual novo (direção A)

Protótipo estático e clicável das **oito telas que continuam no app** fora da abertura
e do painel principal (protótipo da #507) e fora das que saem (assistente #498; sinais
de negociação, estúdio de fotos, baixador e gravação de tela #514). Faz parte do mapa
**Mini rebranding** (#506), ticket **Protótipo: as demais telas que ficam, no visual novo** (#515).

Cada tela está vestida na linguagem da **direção A — Dois palcos**, que o dono escolheu na #507,
reaproveitando os tokens dessa direção (fundo `#0b0b0d`, tinta `#f3efe8`, brasa `#ff6a3d`,
anil `#8ea2ff`, fontes Bricolage Grotesque + JetBrains Mono, o glifo de duas metades).
Nenhuma função de tela mudou — só a aparência. O nome do produto é o marcador trocável `[NOME]`.

## Página do dono
`pagina-do-dono.html` — antes/depois por tela, a lista do que cada tela faz, troca de tamanho
(1920×1080 / 1280×800) e de nome, link para abrir cada protótipo clicável, e as perguntas.
É a página que vai para o Lavish; a reação do dono fecha o ticket.

## As oito telas (`tela-<id>.html`)
Cor segue o palco: **laranja** = vídeo por IA, **índigo** = câmera do iPhone, **branco** = utilitárias.

| id | Tela | Palco |
|----|------|-------|
| `criar-video` | Criar vídeo com IA (abas Criador de IA · Foto➔Vídeo · Recortador Seguro · Mesclador) | Vídeo |
| `studio` | Studio (gerador de vídeo por IA em janela própria) | Vídeo |
| `camera-virtual` | Câmera Virtual (abas Identidade Simulada · Avançado) | Câmera |
| `cam-live` | CAM LIVE (Cenas · Áudio · Controles) | Câmera |
| `ponte-de-camera` | Ponte de Câmera (Celular➔PC · PC➔Celular) | Câmera |
| `controle-do-celular` | Controle do Celular (Dispositivos · Controles · Aplicativos · Navegador · Identidade Simulada · Sequestro de Câmera) | Câmera |
| `fazenda` | Fazenda de Navegadores (Controle da Fazenda · Painel de Perfis · Registros ao Vivo) | Utilitária |
| `ajustes` | Ajustes (Geral · API · Núcleo Pro · Automação do YouTube · Sobre) | Utilitária |

Cada tela aceita `?nome=<NOME>` para trocar o marcador. `comum.css`/`comum.js` são compartilhados.

## Antes / depois
- `antes/<tela>-<tamanho>.png` — a tela como está hoje, renderizada do bundle no head da PR da
  remoção do assistente (sem moldura de Mac/iPhone/PC). `studio` é mesmo um quadro quase vazio:
  o gerador externo carrega numa janela própria.
- `depois/<tela>-<tamanho>.png` — a proposta, capturada de `tela-<id>.html`.

## Como abrir
```
npx -y lavish-axi pagina-do-dono.html      # abre a página do dono no Lavish
# ou, para ver uma tela solta:
python3 -m http.server 8000                # e abрir http://127.0.0.1:8000/tela-criar-video.html
```
