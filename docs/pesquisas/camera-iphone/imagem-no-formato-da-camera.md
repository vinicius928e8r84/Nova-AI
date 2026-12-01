# A imagem no formato e na aparência da câmera do modelo

Pesquisa do ticket "Pesquisa: a imagem no formato e na aparência da câmera do modelo", do mapa "Câmera do iPhone estável e realista: o mapa até a spec". Feita em 01/12/2026 só com o código do repositório e com fontes da Apple e do WebKit. **O aparelho não foi usado.** O que só o aparelho responde está marcado como "medir" e virou um ticket novo.

## Resposta curta

- **A ponte já acerta a resolução do vídeo de prévia** (lê o formato que o app pediu), mas **chuta o resto com números do iPhone 8 Plus**: foto 4032×3024, gravação 1920×1080 e, se não achar o formato, 1584×1188. Isso não acompanha o modelo simulado (27 modelos no banco, do 8 ao 15 Pro Max) nem o que cada app pede.
- **A imagem de origem é pequena demais.** O CAM LIVE manda no máximo 1080×1920 (padrão 720×1280). Para a foto de 4032×3024 isso é ampliar de 2,8 a 4,2 vezes: a foto sai mole, e o app que olha nitidez ou o tamanho do arquivo estranha.
- **A câmera frontal não tem tratamento nenhum**: mesma rotação fixa, sem espelho e com o rótulo de câmera traseira. O WebKit mostra que o app precisa de rotação e espelho diferentes na frontal; é a diferença mais visível e a primeira a medir.
- **Cor, ruído e balanço de branco**: a ponte não mexe em nenhum. A etiqueta de cor do vídeo tem uma combinação estranha (matriz 601 com transferência 709). O ruído e o balanço de branco que a câmera real dá não existem; é o item mais caro e de menor valor.
- **Ordem sugerida para a spec**: (1) tamanhos pedidos pelo app em vez de constantes e foto só quando o app pede; (2) frontal; (3) origem maior e em 4:3 para foto; (4) quadros por segundo sem repetição; (5) cor; (6) ruído e balanço de branco, só se alguém provar que algum app olha.

## O que a ponte entrega hoje

Caminho: o CAM LIVE desenha num canvas, tira um JPEG (qualidade 0,85, até 2 MiB) e manda ao Mac; o Mac guarda só o último JPEG e o serve por HTTP no túnel; a ponte, dentro do `mediaserverd`, baixa esse JPEG a cada tique de um relógio e desenha três saídas a partir dele.

| Item | O que a ponte faz | Fonte no código |
|---|---|---|
| Tamanho da origem | Canvas do CAM LIVE: padrão 720×1280 a 30 quadros por segundo; só 720 ou 1080 de lado curto; proporções do celular: 16:9, 19,5:9, 4:5 e 1:1 (4:3 só no modo "pc") | `app/dist/cam-live-modelo.js:10-17`, `app/dist/cam-live-dados.js:42-45` |
| JPEG | Qualidade 0,85; teto de 2 MiB no CAM LIVE, no Mac e na ponte; ponte recusa lado acima de 4096 | `app/dist/cam-live-codificadores.js:9-10`, `app/electron/services/cam-live-iphone-quadro.js:3-4`, `iphone/camera/Quadros.m:120,128` |
| Prévia (vídeo) | Tamanho do formato "ao vivo" que o app ligou; se não achar, 1584×1188. YUV 4:2:0 de faixa cheia | `iphone/camera/Grafo.m:204-219`, `iphone/camera/Quadros.m:285` |
| Foto | Sempre 4032×3024, YUV de faixa cheia | `iphone/camera/Grafo.m:224`, `iphone/camera/Quadros.m:290` |
| Gravação de filme | Sempre 1920×1080, YUV de faixa de vídeo; só entra se a entrada do compressor for 1920×1080 `420v` | `iphone/camera/Quadros.m:301`, `iphone/camera/Saidas.m:18-25` |
| Enquadramento | A imagem gira 270° em todas as saídas e é ampliada até cobrir o destino, cortando o que sobra, centralizado. Presume origem em retrato | `iphone/camera/Quadros.m:84-111`, chamadas com `270` em `:285,291,302` |
| Frontal | Não há código que olhe a frontal. A amostra sai sempre com `PortTypeBack` | `iphone/camera/Quadros.m:206`, `iphone/camera/Controle.m:144`; nenhuma ocorrência de "Front" em `iphone/camera/*.m` |
| Quadros por segundo | Relógio fixo no valor do controle (30 na injeção, 15 na prévia), sem olhar a faixa de quadros do formato; a duração do quadro é 1/30 e o horário é o do relógio do aparelho | `app/electron/services/ios-camera-injecao.js:17,34`, `iphone/camera/Quadros.m:214,433` |
| Cor | Desenha em Display P3 e etiqueta o buffer com primárias P3 D65, transferência ITU-R 709 e matriz ITU-R 601 | `iphone/camera/Quadros.m:175-180,427` |
| Ruído, balanço de branco, exposição | Nada: a imagem sai como o CAM LIVE a desenhou | (ausência) |
| Foto a cada tique | Com a injeção contínua (`previewOnly` falso) e uma fonte de foto no grafo, a ponte desenha uma foto de 4032×3024 (cerca de 18 MB) 30 vezes por segundo, mesmo sem ninguém pedir foto | `iphone/camera/Quadros.m:273-277,316` |

## O que a câmera real entrega

**Dito pela Apple** (fichas técnicas de suporte da Apple, páginas SP768, SP781, SP804, SP830, SP851, SP873, SP875 e SP904 em `support.apple.com/kb/<código>`):

- iPhone 8 Plus: câmeras de 12 MP (grande-angular e teleobjetiva); foto em HEIF e JPEG; captura de cor ampla nas fotos; vídeo 4K a 24, 30 ou 60, 1080p a 30 ou 60, 720p a 30; câmera lenta 1080p a 120 ou 240; frontal de 7 MP com vídeo 1080p a 30; vídeo gravado em HEVC ou H.264.
- iPhone XR e XS: frontal de 7 MP. Do 11 em diante: frontal de 12 MP.
- iPhone 12 em diante: vídeo HDR com Dolby Vision (até 4K a 30 no 12 e a 60 no 13). iPhone 13 em diante: modo Cinematográfico (1080p a 30).
- iPhone 14 Pro, 15 Pro e 15 Pro Max: principal de 48 MP (a ficha do 15 Pro Max cita fotos de 24 MP e 48 MP); iPhone 13 e 14: principal de 12 MP e frontal de 12 MP.
- A Apple escreve megapixels, não largura por altura. 12 MP em 4:3 é 4032×3024, o número que a ponte já usa; **o tamanho exato da frontal de 7 MP e dos demais modelos não está na ficha: medir.**

**Dito pela documentação de programação da Apple** (AVFoundation, `developer.apple.com/documentation/avfoundation`):

- `AVCaptureConnection.isVideoMirrored`: a conexão pode espelhar o vídeo; nas saídas de dados a Apple diz que a conexão espelha cada quadro entregue ao app. `automaticallyAdjustsVideoMirroring`: em algumas configurações a conexão já espelha por padrão e o valor muda ao trocar de câmera. Ou seja, **espelhar ou não é decisão de cada app e de cada sessão**.
- `AVCaptureDevice.Format.highResolutionStillImageDimensions`: o tamanho máximo da foto muda por formato do aparelho. Ou seja, **o tamanho da foto é o que o app pede, dentro do que o modelo permite**.

**Dito pelo código aberto do WebKit** (`Source/WebCore/platform/mediastream/cocoa/AVVideoCaptureSource.mm`, branch main, lido em 01/12/2026), que é o que o Safari usa quando um site pede a câmera:

- A lista de tamanhos que o site pode pedir vem de todos os formatos do aparelho (`generatePresets`, linhas 1531-1560), cada um com suas faixas de quadros.
- A rotação do quadro depende da câmera: nos casos de 90° e 270°, a frontal usa `Left`/`Right` e a traseira o inverso (`computeVideoFrameRotation`, linhas 1396-1424). Ou seja, **para a mesma posição do aparelho, os buffers da frontal e da traseira chegam girados de forma diferente**.
- O espelho vem da própria conexão: `[captureConnection isVideoMirrored]` entra na criação do quadro (linha 1435). O Safari não decide espelhar sozinho.

**Não achei fonte primária** do Instagram, TikTok e WhatsApp (são apps fechados). O que eles pedem à câmera (tamanho, quadros, formato de pixel, espelho) só se sabe medindo.

## Diferenças, custo e risco

Custo: P = um ticket pequeno, M = médio, G = grande. "Onde": Mac (CAM LIVE e serviço do Mac), ponte (iPhone) ou os dois.

| # | Diferença | Onde | Custo | Risco | Nota |
|---|---|---|---|---|---|
| 1 | Foto e gravação usam constantes do 8 Plus; só a prévia lê o formato do app | ponte | P | baixo | A ponte já lê `liveFormat` na prévia (`Grafo.m:204`) e já guarda o `portType` do pedido de foto (`Foto.m:90-122`), mas esse resumo não traz o tamanho pedido: falta ver se o pedido o traz (medir). Seguir o que o app pede acompanha o modelo sem tabela. Pelo código, gravação em outros tamanhos (4K, 720p) não é trocada: a entrada só é guardada se for 1080p `420v` (a confirmar na medição) |
| 2 | A foto de 4032×3024 é desenhada a cada tique, sem pedido | ponte | P | baixo | Desenhar só quando há pedido de foto tira cerca de 18 MB por quadro do caminho de 30 por segundo. Ajuda também a estabilidade (ticket da medição das quedas) |
| 3 | Frontal igual à traseira: rotação fixa, sem espelho, rótulo `PortTypeBack` | ponte | M | alto | O tipo de porta do fluxo já é lido na ponte. Falta saber, por app, a rotação e o espelho que cada um aplica. Só dá para fechar com medição por app. API privada: cada versão do iOS pode mudar |
| 4 | Origem pequena (720×1280 padrão, 1080×1920 no máximo) ampliada de 2,8 a 4,2 vezes na foto | Mac e ponte | M | médio | Subir o padrão para 1080 e dar ao modo celular a proporção 4:3 é barato (só o Mac). Foto nítida pede uma origem grande sob demanda, que bate no teto de 2 MiB e de 4096 de lado nos três pontos (CAM LIVE, Mac, ponte) |
| 5 | Corte de 16:9 para 4:3 na prévia e na foto (perde cerca de 25% dos lados) | Mac | P | baixo | A câmera real mostra o 4:3 inteiro do sensor. Com origem em 4:3 o corte some. Vídeo em 16:9 já combina |
| 6 | Quadros: relógio fixo que baixa o último JPEG; sem número de quadro, repete quadro quando o relógio é mais rápido e pula quando é mais lento; o CAM LIVE descarta quadro enquanto o anterior ainda não foi enviado | os dois | M | baixo | Um número de sequência no JPEG deixaria a ponte pular repetidos e carimbar o horário certo. 60, 120 e 240 por segundo da câmera real ficam fora (o teto do USB é 30, em `cam-live-desenho.js:7`) |
| 7 | Cor: matriz 601 com transferência 709, tamanho de faixa por saída diferente (cheia na prévia e na foto, de vídeo na gravação) | ponte | P depois de medir | médio | Escolher a etiqueta certa depende de ler o que a câmera real marca. Em 12 em diante, a câmera real grava HDR (Dolby Vision) em 10 bits; a ponte só faz 8 bits |
| 8 | Ruído, balanço de branco e exposição ausentes | ponte (filtros do Core Image) ou Mac | G | alto | Ruído desenhado a 30 por segundo em 4032×3024 não cabe; só na prévia e no vídeo, ou uma vez por foto. O JPEG a 0,85 apaga ruído fino se o ruído for posto no Mac. Valor incerto: nada indica que um app compare ruído |
| 9 | Modelos com principal de 48 MP | ponte | M | médio | O padrão de foto desses modelos pode não ser 12 MP; o que o app pede (diferença 1) cobre isso sem tabela por modelo |
| 10 | O mesmo tratamento para Instagram, TikTok e WhatsApp | ponte | ? | ? | Sem fonte primária. Entra no ticket novo de medição |

**Onde se mexe**: as diferenças 1, 2, 3, 7, 8 e 9 são só da ponte; 5 é só do Mac; 4 e 6 são dos dois. Nenhuma exige mudar o iOS nem trocar pacote além do da ponte.

## O que ficou sem resposta

Tudo o que depende de o app ligar a câmera, por app e por câmera (frontal e traseira), com a injeção desligada: o tamanho de prévia, de foto e de gravação pedido, a faixa de quadros, o formato de pixel, a etiqueta de cor, se a conexão vem espelhada e a rotação dos buffers. O pacote de teste atual (`0.1-41+quedas1`) registra quedas, não formatos. Virou o ticket novo "Pesquisa: o formato real que cada app pede à câmera do iPhone 8 Plus", bloqueado pela medição das quedas, porque usa as mesmas sessões e o mesmo aparelho.

## Fontes

- Código: `iphone/camera/Quadros.m`, `Grafo.m`, `Saidas.m`, `Controle.m`, `Foto.m`; `app/electron/services/ios-camera.js`, `ios-camera-injecao.js`, `cam-live-iphone-quadro.js`, `cam-live-iphone-midia.js`; `app/dist/cam-live-modelo.js`, `cam-live-dados.js`, `cam-live-codificadores.js`, `cam-live-desenho.js`; `iphone/modelo/models.json` (27 modelos).
- Apple, fichas técnicas: `https://support.apple.com/kb/SP768` (8 Plus), `SP781` (XR), `SP804` (11), `SP830` (12), `SP851` (13), `SP873` (14), `SP875` (14 Pro), `SP904` (15 Pro Max); lista de modelos em `https://support.apple.com/en-us/108044`.
- Apple, AVFoundation: `https://developer.apple.com/documentation/avfoundation/avcaptureconnection/isvideomirrored`, `.../automaticallyadjustsvideomirroring`, `https://developer.apple.com/documentation/avfoundation/avcapturedevice/format/highresolutionstillimagedimensions`.
- WebKit: `https://github.com/WebKit/WebKit/blob/main/Source/WebCore/platform/mediastream/cocoa/AVVideoCaptureSource.mm`.
