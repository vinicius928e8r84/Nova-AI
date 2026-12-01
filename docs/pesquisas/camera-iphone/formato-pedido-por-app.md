# O formato que cada app pede à câmera do iPhone 8 Plus

Pesquisa do ticket "Pesquisa: o formato real que cada app pede à câmera do iPhone 8 Plus", do mapa "Câmera do iPhone estável e realista: o mapa até a spec". Pergunta: que tamanho, quadros por segundo, formato de pixel, etiqueta de cor, espelho e rotação cada app pede à câmera, na frontal e na traseira, com a injeção desligada.

Medido em 01/12/2026 no iPhone 8 Plus de prova (iOS 16.7.16), com uma variante só de leitura do pacote de teste da câmera (`0.1-41+medicao1`, descrita em "Como se mediu"). **TikTok e WhatsApp não estavam instalados nesta primeira medição; foram medidos depois (ticket #423) e estão na seção "TikTok e WhatsApp".**

## Resposta curta

- **O formato muda por modo e por câmera, não por app.** O mesmo sensor entrega, ao mesmo app, tamanhos e cores diferentes conforme o modo (foto, vídeo, câmera lenta) e a câmera (traseira, frontal). Uma tabela por modelo basta; não precisa de uma por app. Mudou com o ticket #423: o WhatsApp recebe `420v` sRGB/709 e o TikTok `420f` sRGB/601, então o pixel e a cor da entrada também mudam por app (seção "TikTok e WhatsApp").
- **Câmera, modo Foto, traseira**: prévia 1584×1188, foto 4032×3024, as duas em `420f` com cor "P3/601" (primárias P3, matriz 601). A foto salva é HEIC 4032×3024.
- **Câmera, modo Foto, frontal**: prévia 1440×1080, foto 3088×2320 (7 MP), mesma cor. A ponte hoje usa 4032×3024 e rótulo de traseira também na frontal.
- **Câmera, modo Vídeo**: o sensor entrega 2304×1296 na traseira e 1920×1080 na frontal, em `420v` com cor "sRGB/709". O arquivo sai sempre em HEVC 1920×1080, 30 quadros por segundo, etiquetas 709/709/709, faixa limitada. A foto tirada nesse modo muda de tamanho: 3520×1980 (traseira) e 3840×2160 (frontal), `420f`, "sRGB/601".
- **O pedido de foto não traz o tamanho.** Traz o tipo de captura, as portas e a escala; o tamanho vem da saída física do nó, que o app e o modo já fixaram.
- **Safari** (câmera pedida por um site): o tamanho é o que o site pede, de 352×288 até 3840×2160, e chega em `420f` com cor "sRGB/601". **Instagram**: a prévia chega **já girada**, 720×1280 `420f`, e o som chega por um caminho de dados de áudio, não pelo arquivo de filme.
- **Rotação e espelho**: a rotação do arquivo é só uma marca (matriz de rotação de 90° no vídeo, orientação 6 na foto); o buffer não é girado, **exceto no Instagram**, que tem um nó de rotação no grafo. Espelho não foi medido: nenhum nó de espelho apareceu em nenhum grafo. Mudou com o ticket #423: o espelho foi medido com a injeção ligada (seção "TikTok e WhatsApp").

## Como se mediu

- Variante descartável do pacote de teste `0.1-41+quedas1`, só com leitura: a cada conexão de nós do grafo da câmera ela registra o tamanho, o formato de pixel e a cor exigidos por cada saída e entrada, e, uma vez por nó, a primeira amostra que chega ao app (tamanho, formato, anexos de cor). Não muda nada do que a ponte faz. Fica em branch local sem envio; não vai para a `main`.
- Injeção **desligada** em todas as medidas. O Nova não foi ligado; só o pacote de teste estava no aparelho.
- Câmera: toques por VNC para cada modo, foto e vídeo em cada câmera e 2x. Arquivos tirados do aparelho e abertos no Mac com `ffprobe` e com o leitor de imagens do próprio sistema (ImageIO). Safari: página local que pede a câmera com vários tamanhos e mede os quadros por 2,5 a 5 s. Instagram: câmera dos stories (abre na frontal), troca de câmera e vídeo de 5 s, descartado sem publicar.
- No fim do bloco o pacote original voltou ao aparelho (ver "Falta").

## Câmera (Apple), injeção desligada

"Saída física" é o que o nó da câmera exige do sensor; o tamanho entre parênteses é o do buffer com margem de alinhamento.

| Modo e câmera | Prévia (saída física) | Foto (saída física) | Arquivo final |
|---|---|---|---|
| Foto, traseira 1x | 1584×1188 (buffer 1584×1200), `420f`, P3/601 | 4032×3024, `420f`, P3/601 | HEIC 4032×3024, Display P3, orientação 6 |
| Foto, traseira 2x | igual ao 1x; os dois nós de lente existem no grafo | igual | HEIC 4032×3024 com `DigitalZoomRatio` 2 |
| Foto, frontal | 1440×1080 (1440×1088), `420f`, P3/601 | 3088×2320, `420f`, P3/601 | HEIC 3088×2320, orientação 6 |
| Vídeo, traseira | 2304×1296, `420v`, sRGB/709 | 3520×1980 (3520×1984), `420f`, sRGB/601 | HEVC Main 1920×1080, 30 fps, bt709, faixa limitada, rotação 90° |
| Vídeo, frontal | 1920×1080 (1920×1088), `420v`, sRGB/709 | 3840×2160, `420f`, sRGB/601 | HEVC 1920×1080, 29,97 fps, bt709, rotação 90° |
| Vídeo, traseira 2x | igual à traseira | igual | igual (1920×1080, 30 fps) |
| Câmera lenta, traseira | 1920×1080, `420v`, sRGB/709, em **uma saída chamada "Preview"** | 1920×1080 | não gravado |

- O compressor de vídeo recebe sempre 1920×1080 (1920×1088) `420v` sRGB/709, nas duas câmeras. É exatamente o que a ponte espera na gravação (1080p `420v`).
- Faixa de quadros do fluxo no modo Foto: mínimo 15, máximo 30 por segundo.
- Áudio do arquivo de vídeo: AAC-LC, 44,1 kHz, mono, cerca de 90 kbps.
- A saída "Preview" separada, só da câmera lenta, é a que a ponte não reconhece (`roleForOutput`): é a causa já vista de "saída física sem papel conhecido".
- Amostra real que chega ao grafo (foto): 420f, primárias P3_D65, transferência 709, matriz 601, mais um dicionário de dados do sensor (exposição, ganho, foco, balanço de branco, ruído).

## Safari (grafo do WebKit), injeção desligada

| O que o site pede | O que o site recebeu (modo retrato) | Saída física | Buffer na entrada do app |
|---|---|---|---|
| só `facingMode` traseira | 480×640, 30 fps | 640×480, `420v`, sRGB/601 | 640×480 `420f` sRGB/601 |
| só `facingMode` frontal | 480×640, 30 fps | 772×580 (772×592), `420v`, sRGB/601 | 640×480 `420f` |
| traseira 3840×2160 a 30 | 2160×3840, cerca de 31 fps | 3840×2160, `420v`, sRGB/709 | 3840×2160 `420f` sRGB/601 |
| traseira 1920×1080 a 30 | 1080×1920, cerca de 31 fps | 1920×1080 (1920×1088) | 1920×1080 `420f` |
| traseira 1280×720 a 30 | 720×1280, cerca de 30 fps | 1280×720 | 1280×720 `420f` |
| traseira 1920×1080 a 60 | 1080×1920, cerca de 57 fps | 1920×1440, `420v`, sRGB/709 | 1920×1440 `420f` |
| traseira 352×288 | 288×352 | 352×288, `420v`, sRGB/601 | 352×288 `420f` |
| frontal 1280×720 a 30 | 720×1280 | 1280×720 | 1280×720 `420f` |
| frontal 1920×1080 a 30 | 1080×1920 | 1920×1080 (1920×1088) | não registrado (só a conexão) |

- O site vê o tamanho girado (retrato), porque o WebKit gira; o buffer que chega ao app vem **sem girar** (largura maior que a altura).
- Um nó "conversor/zoom" fica entre a saída física e o app e entrega sempre `420f`; as primárias do buffer que o app recebe são 709, não P3.
- O Safari desta versão **não oferece lanterna, zoom nem balanço de branco** em `getCapabilities()` (só tamanho, quadros de 1 a 60 e `facingMode`).
- O Safari usa `AVCaptureVideoDataOutput` (a fila remota de dados).

## Instagram (câmera dos stories), injeção desligada

| Câmera | Saída física (vídeo) | Saída física (foto) | Buffer na entrada do app |
|---|---|---|---|
| frontal (a que abre primeiro) | 1280×720, `420f`, sRGB/601 | 3840×2160, `420f`, sRGB/601 | **720×1280** `420f`, 709/709/601 |
| traseira | 1408×792 (1408×800), `420f`, sRGB/601 | 4224×2376 (4224×2384), `420f` | 720×1280 `420f` |

- Entre a saída física e o app há um nó "Conversor de vídeo / Rotador / Zoom" (na frontal, também "Escalador"): **o Instagram recebe o buffer já em retrato**, o que o Safari não recebe.
- Som: o Instagram grava por uma segunda fila remota (`AVCaptureAudioDataOutput`), amostras PCM de 48 kHz, 16 bits, mono. Não passa pelo nó de arquivo de filme que a ponte troca.

## TikTok e WhatsApp (ticket #423)

Medido em 01/12/2026 com a mesma variante só de leitura (`0.1-41+medicao3`), com a injeção desligada e ligada; as saídas físicas e o buffer que chega ao app foram iguais nos dois casos, nos dois apps. Fotos e clipes foram descartados no app, sem publicar nem enviar.

| App | Saída física (vídeo) | Saída física (foto) | Buffer na entrada do app |
|---|---|---|---|
| TikTok, câmeras do "+" | 1408×792 (1408×800), `420f`, sRGB/601 (traseira) e 1280×720, `420f`, sRGB/601 (frontal) | 3840×2160, `420f`, sRGB/601 | **720×1280** `420f`, sRGB/601 (**já em retrato**, como o Instagram) |
| WhatsApp, câmera de Novedades | 2112×1188 (2112×1200), `420v`, sRGB/709 (a que apareceu na maioria das conexões, traseira) e 1920×1080 (1920×1088), `420v`, sRGB/709 (a que apareceu uma vez, frontal) | 3840×2160, `420f`, sRGB/601 | **1080×1920** `420v`, sRGB/709 (**já em retrato**) |

- A traseira e a frontal foram separadas pelo tamanho (o 1408×792 é o mesmo da traseira do Instagram e o 1920×1080 é o mesmo do vídeo frontal da Câmera); o app não diz qual câmera abriu em cada conexão.
- **Arquivos** (injeção desligada, tirados da pasta do app antes de descartar): TikTok grava HEVC **1080×1920**, 30 quadros, `yuv420p`, 709/709/709, **sem marca de rotação** (o vídeo já nasce em retrato), com áudio AAC **estéreo** 44,1 kHz, cerca de 97 kbps; a foto é JPEG 1080×1920 sRGB (sem rotação). WhatsApp grava HEVC Main 1080×1920, 30 quadros, 709/709/709, com áudio AAC-LC **mono** 48 kHz, cerca de 63 kbps. Detalhes dos dois no documento dos dados da foto e do vídeo.
- **O WhatsApp recebe `420v` (faixa limitada) e cor sRGB/709; o TikTok, o Instagram e o Safari recebem `420f` (faixa total) e sRGB/601.** O pixel e a cor da entrada mudam de app para app, não só o tamanho.
- O som do WhatsApp chega pela mesma fila remota de áudio do Instagram (PCM de 48 kHz, 16 bits, mono). O TikTok não mostrou nenhuma amostra de áudio no grafo da câmera.
- **Espelho** (medido com a injeção ligada, pela imagem de teste com um "F" e as letras ESQ e DIR): a prévia da **frontal** aparece espelhada na Câmera, no WhatsApp e no TikTok (o "F" e as letras ficam invertidos); a prévia da traseira do WhatsApp, não. No TikTok a imagem de teste apareceu espelhada em todas as capturas (prévia e foto salva), inclusive onde pelo roteiro deveria ser a traseira; não li do app qual câmera estava ativa em cada tela. O vídeo frontal da Câmera salvo com a injeção ligada sai **sem espelho**. Nenhum nó de espelho aparece no grafo: o espelho é feito pelo app ou pelo sistema, depois da ponte.

## O que isto fecha na pesquisa do formato

- **"Tamanhos pedidos"**: a ponte tem 4032×3024 fixo na foto e 1920×1080 `420v` fixo na gravação. A foto fixa só vale para o modo Foto traseira; frontal (3088×2320) e foto em modo Vídeo (3520×1980 e 3840×2160) pedem outro tamanho. A gravação em 1080p `420v` confere nas duas câmeras. A prévia já segue o app (lê o formato da saída).
- **"Frontal"**: tamanho, formato e lente próprios (ver tabela); o rótulo da ponte (`PortTypeBack`) e a lente do arquivo ficam errados na frontal. A rotação do arquivo é a mesma nas duas (90°).
- **"Cor"**: a real depende do modo: P3/709/601 em foto, 709/709/709 no vídeo gravado, 709/709/601 na entrada de Safari e Instagram. A ponte usa uma etiqueta só para todos os modos (a pesquisa seguinte, dos dados da foto e do vídeo, mostra o que sai no arquivo).

## O que não foi medido

- **TikTok e WhatsApp**: a saída física de cada câmera não foi separada pelo app (só pelo tamanho); a chamada de vídeo do WhatsApp não foi medida (regra: não ligar para ninguém).
- **Espelho**: medido só com a injeção ligada; o espelho da frontal sem injeção não foi comparado.
- Foto do Instagram (para não deixar rascunho na conta); modo Retrato da Câmera; Safari frontal em 1920×1080 (só a conexão foi registrada); quadros por segundo da Câmera e do Instagram na prévia (o arquivo de vídeo dá 30 e 29,97).
- Tamanho pedido por cada app em outros aparelhos: só o 8 Plus foi medido.

## Fontes

- Medidas: registro do pacote de teste no aparelho, `ffprobe` dos arquivos de vídeo e ImageIO dos arquivos de foto.
- Código: `iphone/camera/Grafo.m`, `Saidas.m`, `Foto.m`, `Quadros.m`, `CicloDoGrafo.m`.
- Pesquisa anterior: `docs/pesquisas/camera-iphone/imagem-no-formato-da-camera.md` (branch `research/imagem-no-formato-da-camera`), que listou as dez diferenças e deixou esta medição.
