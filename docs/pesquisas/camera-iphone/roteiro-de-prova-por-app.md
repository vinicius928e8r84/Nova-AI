# Roteiro de prova da câmera do iPhone, por app

Roteiro do ticket #429, filho da spec #427 ("Câmera do iPhone estável e realista"). É o roteiro que os tickets de implementação citam em "Prova no aparelho" (#432 a #440). Prova, em cada um dos cinco apps (Câmera, Safari, Instagram, TikTok e WhatsApp), que a injeção não cai e que a imagem e o som ficaram coerentes. Cada medida diz o que medir, com que ferramenta, qual é a linha de base nas cinco pesquisas desta pasta e quando passa.

O roteiro está em três arquivos, para ler na ordem:

1. Este, `roteiro-de-prova-por-app.md`: as regras e o passo a passo em cada app.
2. [`roteiro-preparo-e-restauracao.md`](roteiro-preparo-e-restauracao.md): guardar o pacote anterior, instalar o de mais registro, o vigia, a fonte de teste e, no fim, restaurar o anterior.
3. [`roteiro-medidas.md`](roteiro-medidas.md): cada medida (estabilidade e F1 a F8), com a ferramenta, a linha de base e quando passa.

As cinco pesquisas, citadas pelas siglas abaixo:

| Sigla | Documento |
|---|---|
| **Quedas** | [`quedas-da-camera.md`](quedas-da-camera.md) |
| **Formato** | [`formato-pedido-por-app.md`](formato-pedido-por-app.md) |
| **Dados** | [`dados-da-foto-e-do-video-com-injecao.md`](dados-da-foto-e-do-video-com-injecao.md) |
| **Som** | [`som-por-app-com-injecao.md`](som-por-app-com-injecao.md) |
| **Reação** | [`reacao-ao-aparelho-com-injecao.md`](reacao-ao-aparelho-com-injecao.md) |

## Regras do roteiro

- **Lote 1** (#363): o Mac de prova e o iPhone 8 Plus ligado a ele pelo `iproxy` na porta 2222. Tudo roda no Mac, dentro da trava `lockf -t 3600 /tmp/fm-mac.lock`, a mesma que `scripts/prova/lote.js mac` segura. Quem estiver com a trava termina antes; o roteiro não a toma de ninguém.
- **Pacote de mais registro**: `com.aquiles.obsgraph-bridge` versão `0.1-41+quedas1` (ticket #386), que grava o motivo de cada queda, cada parada pulada e cada troca do orçamento de buffers, e acrescenta a chave `quedas` ao estado. Onde está: `camera-0.1-41+quedas1.deb`, 38112 bytes, SHA-256 `98cbf8cd934bf7dc089c873ee97931d11c37ab2bd4f20ff826075bee76ae8304`, no Mac de prova em `/tmp/wf386-pacote/camera.deb`; código na branch `agent/pi/wf-386-20261130` (commits `73666e9` e `0a9b212`), que não é a `main`. Se esse arquivo não estiver mais no Mac, monte de novo da branch (`iphone/retrato/montar-pacotes.sh`) e confira que a versão do `.deb` é a `0.1-41+quedas1`.
- **Pacote de observação (opcional)**: as medidas do formato que o app recebe (F6) e dos pedidos de flash, lanterna, foco e exposição (F8) usaram a variante só de leitura `0.1-41+medicao3`, que soma o registro de formato e de pedidos ao das quedas. Ela está só na branch local `agent/pi/nova-pesq-385-pacote` (commit `c6eb65f`), sem envio. Sem ela, o roteiro mede essas duas coisas só pelo arquivo que o app gera e pelo estado da ponte.
- **O que a PR de cada ticket leva ao aparelho**: o roteiro mede a ponte e o Nova do head da PR. Quando o ticket muda a ponte (#428, #430, #431, #433 a #440), o `.deb` da PR substitui o de mais registro nas rodadas "depois", e o registro de quedas precisa continuar nele: confira com `strings` no `.dylib` do pacote montado que o caminho `/var/tmp/obs-graph-bridge-quedas.jsonl` está lá. Se o ticket mudar o formato do estado, atualize as chaves da seção "Vigia do estado" de `roteiro-preparo-e-restauracao.md`.
- **Antes e depois**: cada medida roda com a injeção desligada (a câmera real, quando a linha de base ainda não existe para o que você mede) e com ela ligada, no mesmo aparelho, na mesma sala e com a mesma fonte.
- **Nada sai do aparelho para a rede**: nenhuma foto, vídeo, chamada ou mensagem é publicada, enviada ou postada. Fotos e clipes são descartados no próprio app depois de copiados. Valores de localização não são copiados para o relatório.
- **A prova é feita nos toques por VNC** no aparelho (como nas pesquisas). Os apps de terceiros precisam estar com conta já aberta pelo dono; o roteiro não faz login.

## Por app

Em cada app, o primeiro bloco é o que se faz com a injeção ligada; marque cada cenário no log do vigia com `cenario "<nome>"`. As colunas das tabelas dizem quais medidas (códigos de `roteiro-medidas.md`) valem naquele app.

### Câmera (foto e vídeo, frontal e traseira)

Lugar da mídia: `/var/mobile/Media/DCIM/` (use `no_iphone ls -t /var/mobile/Media/DCIM/*APPLE/ | head`); copie o arquivo com `trazer_do_iphone` e descarte-o na Câmera depois.

| Cenário | Passos | Medidas |
|---|---|---|
| Abrir e fechar | abrir a Câmera, fechar, 3 vezes | E1, E2, E3 (a parada é repassada ao original: `graphStopsSkipped` não sobe) |
| Foto traseira | Foto, 1x e 2x; 3 fotos com flash Sim, Automático e Não (sala escura) | E1 a E3, F2a a F2d, F5c, F6a, F6c, F8c |
| Foto frontal | Foto, frontal | E1 a E3, F2a, F6a, F6b, F6c |
| Vídeo traseiro | Vídeo, 12 a 15 s, com a fonte que pisca; depois 15 s com a lanterna acesa | E1 a E3, F1a a F1c, F3a a F3c, F4a a F4d, F6a, F7a, F8b |
| Vídeo frontal | Vídeo, frontal, 10 s; **o primeiro toque em gravar é o que derrubava** | E1 a E3, F1a, F3a, F4a, F6a, F6b |
| Trocas | 4 trocas frontal/traseira em Foto e 4 trocas 1x/2x | E7, F8f |
| Câmera lenta e câmera rápida | entrar nos dois modos com a injeção ligada | E6 |
| Segundo plano | 15 s fora da Câmera e volta | E1, E2 |
| Foco, exposição e flash | toque, toque longo, barra de exposição, três modos de flash | F8a, F8c, F8d |
| Sessão longa | 4 minutos com a Câmera aberta | E1 a E3 |

### Safari (câmera pedida por um site)

Serve a página de prova pelo Mac e a leva ao iPhone por um túnel, para o Safari abri-la em `localhost` (a câmera só é liberada em contexto seguro):

```sh
python3 -I "$FERRAMENTAS/servidor-da-pagina.py" "$PWD/$FERRAMENTAS" 8765 "$PASTA/safari.jsonl" &
SERVIDOR=$!
ssh -p 2222 $OPCOES -N -R 8765:127.0.0.1:8765 mobile@127.0.0.1 &
TUNEL=$!
```

No Safari do iPhone, abra `http://localhost:8765/pagina-de-prova.html?modo=ciclos` e deixe o aparelho parado, com a tela ligada. Parâmetros: `modo` (`ciclos`, `cores`, `som` ou `toques`), `camera` (`environment` ou `user`), `vezes`, `aberta` e `fechada` (milissegundos), `largura`, `altura`, `fps`, `segundos` (modos `som` e `toques`) e `toques` (quantos toques o modo `toques` espera, 2 por padrão). A página mostra os eventos na tela e, ao fim, manda o resultado ao Mac, que o grava em `$PASTA/safari.jsonl`. No modo `som` o Safari pede um toque na tela para começar.

| Cenário | Endereço | Medidas |
|---|---|---|
| Traseira, frontal e traseira de novo | `?modo=ciclos&vezes=1` com `camera` trocando | E1 a E3, F6d (a página mostra o tamanho e os quadros por segundo recebidos) |
| Aberturas rápidas, 3 s e 3 s | `?modo=ciclos&vezes=10&aberta=3000&fechada=3000` | E1, E4, E5 |
| Aberturas espaçadas | `?modo=ciclos&vezes=6&aberta=3000&fechada=10000` | E1, E4 |
| Limite depois de um reinício | reiniciar o serviço de mídia (`como_root /var/jb/bin/launchctl kickstart -k system/com.apple.mediaserverd`) e rodar `?modo=ciclos&vezes=6&aberta=1500&fechada=1500` | E1, E5 |
| Segundo plano | `?modo=ciclos&vezes=1&aberta=30000`, mandar o Safari ao segundo plano por 15 s e por 40 s, voltar | E1, E2; a faixa de vídeo fica `muda` ao esconder e volta (Quedas) |
| Tamanhos | `?modo=ciclos&vezes=1&largura=1920&altura=1080&fps=30`, e 1280×720 e 3840×2160 | F6d |
| Som | `?modo=som&segundos=5` com a fonte tocando o tom | F7b |
| Toques com ritmo de mão (#454) | `?modo=toques`: a página abre a câmera e mede, de cada toque que recebe, quando o dedo desceu e subiu e quanto deslizou; no último toque registra a foto | intervalo entre o foco e o disparo e duração de cada toque, comparados com o `ritmo.json` da `iphone.sh camera` |
| Luz da tela | `?modo=cores&camera=user` | F8e |
| Localização | uma página que chama `getCurrentPosition` com o ponto simulado ligado | F5c |
| Flash, lanterna e zoom | `applyConstraints` com `torch` e `zoom` | F8a (o Safari não oferece lanterna, zoom nem balanço de branco: o pedido resolve sem efeito, como na linha de base) |

Foto e vídeo não saem do Safari por este roteiro (a página só lê a câmera); F1 a F3 não se aplicam ao Safari.

### Instagram (câmera dos stories)

A conta já está aberta no aparelho. Nada é publicado: o vídeo e a foto são descartados na tela de envio.

| Cenário | Passos | Medidas |
|---|---|---|
| Abrir e fechar a câmera dos stories | abrir pela câmera dos stories (abre na frontal) | E1 a E4 |
| Trocas | 2 trocas frontal/traseira | E1, E4, E7 |
| Vídeo de 5 s | gravar e descartar; `audioReplaced` | E1, E4, F1a (se o arquivo ficar acessível), F7b |
| Segundo plano | 12 s fora e volta | E1, E4 |
| Sessão longa | 4 minutos | E1 a E3 |

Sem linha de base no Instagram para o arquivo de foto e de vídeo (a foto não foi tirada, para não deixar rascunho na conta; o clipe só foi visto na tela de envio): registre o que for medido e marque "sem base". A linha de base do Instagram é a de estabilidade (Quedas: 0 quedas) e a do formato (Formato: buffer 720×1280 já em retrato; som por fila remota, PCM de 48 kHz, mono).

### TikTok: pendente de #423

**Pendente de #423**: o roteiro marca TikTok e WhatsApp assim porque eles só entram quando #423 completa as medições. Na data deste roteiro o #423 já está fechado (PR #426) e a linha de base dos dois apps já está nas cinco pesquisas, nas seções "TikTok e WhatsApp (ticket #423)" e "Completando a medição (ticket #423)". O que o #423 ajustou está em "O que o #423 ajusta no roteiro", e o que ele deixou sem medir, em "Ainda sem medir, depois do #423"; as medidas dessa lista ficam registradas como "sem base" na rodada.

| Cenário | Passos | Medidas |
|---|---|---|
| Abrir a câmera pelo "+" | abrir, foto, foco por toque, ícone de flash | E1 a E3, F2 (a foto não traz EXIF de câmera), F6d, F8a |
| Três trocas de câmera | tocar em trocar 3 vezes | **E7**: a primeira troca com a injeção ligada derrubou o serviço de mídia; as outras duas não |
| Gravar um clipe de 15 s | gravar | E1, F1a, F3a, F4, F7c: sem a injeção o clipe tem HEVC 1080×1920, 30 quadros, 709/709/709, sem marca de rotação e som AAC estéreo 44,1 kHz |
| Foto | tirar e abrir o arquivo na pasta de rascunhos do próprio app (a pasta guarda uma pasta por captura, que continua no aparelho depois de "Descartar") | F6a, F6c |

Linha de base do TikTok: Quedas, "Completando a medição (ticket #423)"; Formato, "TikTok e WhatsApp"; Dados, "TikTok e WhatsApp"; Som, "TikTok e WhatsApp"; Reação, "TikTok e WhatsApp".

### WhatsApp: pendente de #423

**Pendente de #423**, no mesmo sentido do TikTok. A chamada de vídeo não foi medida, por regra (não ligar para ninguém): o roteiro só a mede com uma conta de teste, combinada com o dono.

| Cenário | Passos | Medidas |
|---|---|---|
| Câmera de Novedades | foto, foco por toque, ícone de flash, lente 1x, 2 trocas | E1 a E3, E7, F6d, F8a |
| Vídeo | gravar e salvar | E1, F1a, F3a, F4, F7c: com a injeção o app mostrou "No se pudo guardar el video" e não salvou |
| Chamada de vídeo | abrir a chamada com a câmera do app | E1 a E3, F6a: não medida |

Linha de base do WhatsApp: as mesmas seções do #423 que o TikTok.

#### O que o #423 ajusta no roteiro

Resumo do que a pesquisa #423 mudou nas medidas, para quem executa o roteiro:

- **Frontal da Câmera**: o primeiro toque em gravar vídeo derrubou o serviço de mídia (2 de 2) e o arquivo saiu truncado; a foto frontal não salvou arquivo. Entram em E1 e F6b como linha de base.
- **TikTok, primeira troca de câmera**: derrubou o serviço de mídia (1 de 3 trocas). Entra em E7.
- **Safari, limite**: o serviço de mídia cai logo depois de reiniciar, com a câmera aberta 1,5 s e fechada de 1,5 a 4 s (3 de 3). É o cenário "Limite depois de um reinício" em E5.
- **Pixel e cor da entrada por app**: o WhatsApp recebe `420v` sRGB/709 e o TikTok `420f` sRGB/601; o buffer já chega em retrato nos dois (como no Instagram). Entra em F6d.
- **Som**: o WhatsApp usa a fila remota de áudio do Instagram (PCM de 48 kHz, mono) e o TikTok não mostra amostra de áudio no grafo; nenhum dos dois passa pelo nó que a ponte troca. Entra em F7c.
- **Flash, foco e lanterna**: nenhum dos dois pediu lanterna acima de 0; o flash da foto chegou ao dispositivo nos dois. Entra em F8a.
- **Arquivos**: o TikTok grava HEVC 1080×1920 (sem marca de rotação) e foto JPEG 1080×1920 sRGB sem EXIF de câmera; o WhatsApp grava HEVC 1080×1920 e AAC-LC mono 48 kHz. Entra em F1, F3 e F6a.
- **Espelho da frontal**: aparece espelhada na Câmera, no WhatsApp e no TikTok; o vídeo frontal da Câmera sai sem espelho. Entra em F6c.
- **Luz da tela**: medida no Safari com a câmera frontal. Entra em F8e.

#### Ainda sem medir, depois do #423

- Chamada de vídeo do WhatsApp.
- Clipe do TikTok com a injeção ligada fora de uma queda, e o vídeo do WhatsApp com a injeção (não salva).
- Foto do WhatsApp (o arquivo some ao cancelar), foto do Instagram, e a mídia dos dois apps com o GPS simulado.
- Nível do microfone real no TikTok e no WhatsApp.
- Dez trocas por app (foram quatro na Câmera, três no TikTok e duas no WhatsApp).
- O que o app recebe de volta (`isAdjustingFocus`, lanterna e flash disponíveis) e se o LED acende.

## Relatório da rodada

Para cada app e cada cenário, uma linha: código da medida, valor medido, linha de base, passou ou não. Anexe `estado.jsonl`, o `quedas.jsonl` e as saídas das ferramentas (sem valores de localização). Diga a versão do pacote de teste e a do Nova (head da PR), o que não foi medido e por quê, e que o pacote anterior voltou, com a saída do `diff` da seção anterior.
