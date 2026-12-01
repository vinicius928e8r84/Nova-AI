# O que cada app grava de som com a injeção ligada

Pesquisa do ticket "Pesquisa: o que cada app grava de som com a injeção ligada", do mapa "Câmera do iPhone estável e realista: o mapa até a spec". Pergunta: por qual caminho cada app grava ou transmite o som, e o som que chega ao app é o injetado ou o microfone real.

Medido em 01/12/2026 no iPhone 8 Plus de prova (iOS 16.7.16), com a variante só de leitura do pacote de teste (`0.1-41+medicao1` e `+medicao3`) e a injeção do Nova ligada por um serviço de teste que mandava uma imagem que pisca em branco a cada 2 s e, no mesmo instante, um tom de 1 kHz de 0,2 s (mono, 48 kHz). **TikTok e WhatsApp não estavam instalados nesta primeira medição; foram medidos depois (ticket #423), na seção "TikTok e WhatsApp".**

## Resposta curta

- **Câmera, vídeo: o som injetado chega e sai sem distorção.** O tom saiu com 1000 Hz e 0,2 s, nos mesmos instantes de cada piscada, em AAC-LC, 44,1 kHz, mono, o mesmo formato do arquivo real. O contador `audioReplaced` subiu 372 pacotes em uma gravação de 8 s (43 por segundo, o ritmo do AAC), com `audioDropped` e `audioFetchFailures` em 0.
- **O som chega 0,5 s depois da imagem.** Em quatro piscadas do mesmo arquivo o tom começou 0,52, 0,48, 0,56 e 0,54 s depois do quadro branco. O teste manda os dois no mesmo instante; o atraso vem da fila de pacotes e do codificador.
- **Safari: o som é o microfone real.** O contador `audioReplaced` não sobe e o tom não aparece no microfone do site (nível máximo 0,004 contra 0,35 do tom). O microfone de uma sala quieta deu nível médio de 0,003 a 0,005.
- **Instagram: o som também não passa pela ponte.** O app grava por uma fila de dados de áudio (`AVCaptureAudioDataOutput`, PCM de 48 kHz, 16 bits, mono) e não pelo nó de arquivo de filme que a ponte troca. Numa gravação de 5 s com a injeção ligada a amostra de áudio passou pela fila e `audioReplaced` ficou em 0.
- **A conclusão para a spec**: hoje a injeção de som vale só para a Câmera do iPhone. "Chegar a mais apps" é um gancho novo, em outro ponto do sistema; os dois apps medidos fora da Câmera (Safari e Instagram) gravam o microfone real, e dois (TikTok, WhatsApp) foram medidos no ticket #423, abaixo.

## Como se mediu

- A variante só de leitura registra, uma vez por nó, a primeira amostra de som que passa e o formato dela. O Nova não foi ligado: um serviço de teste mandou imagem e som ao aparelho pela mesma rota.
- Câmera: gravação de vídeo de 8 s com os toques por VNC. O arquivo foi tirado do aparelho e analisado no Mac: `ffprobe` (formato), `ffmpeg` (imagem em tons de cinza e nível de som por janela de 10 ms) e uma soma de Goertzel para a frequência.
- Safari: página local que pede a câmera com o microfone e mede o nível de 5 s (analisador de áudio da página). Instagram: câmera dos stories, vídeo de 5 s, descartado sem publicar.
- Uma primeira tentativa mandava o som em estéreo para uma entrada mono e deu um tom de 500 Hz (a metade, porque o codificador lia o dobro de amostras). Era erro do serviço de teste, foi corrigido e a medição acima é da segunda, em mono. A primeira também media o atraso (0,3 a 0,45 s), mas foi descartada pelo mesmo erro.

## O caminho do som em cada app

| App | Por onde o som passa | O que o app recebe com a injeção | Base |
|---|---|---|---|
| Câmera, vídeo | nó de arquivo de filme (`BWQuickTimeMovieFileSinkNode`), AAC-LC 44,1 kHz mono, 1024 quadros por pacote | **o som injetado** (um pacote da fila por pacote do microfone) | tom e contador no aparelho |
| Câmera, foto | sem som | | |
| Safari, câmera por site | unidade de áudio do WebKit; o grafo da câmera do Safari não tem nó de áudio | microfone real (`iPhone Micrófono`, cancelamento de eco ligado, 44,1 ou 48 kHz) | contador parado e nível da página |
| Instagram | fila remota de áudio (`AVCaptureAudioDataOutput`), PCM 48 kHz, 16 bits, mono | microfone real | formato da amostra e contador parado |
| WhatsApp, câmera de Novedades | fila remota de áudio, PCM (`lpcm`) 48 kHz, 16 bits, mono, a mesma do Instagram | microfone real (o contador `audioReplaced` ficou em 0 na foto e na tentativa de vídeo) | formato da amostra e contador parado |
| TikTok | nenhuma amostra de áudio apareceu no grafo da câmera: o app capta o som por outro caminho que não o do grafo | não medido com a injeção (o clipe com a injeção não foi gravado) | arquivo sem a injeção: AAC estéreo 44,1 kHz |

## O que o arquivo da Câmera mostra

| Item | Resultado |
|---|---|
| Formato | AAC-LC, 44,1 kHz, mono, igual ao do arquivo real |
| Taxa de bits do áudio do arquivo | 15,4 kbps; o arquivo real dá 89 a 95 kbps. Outros arquivos com a injeção: 15,6 e 8,9 kbps. Provável causa: fora dos tons o som injetado é silêncio, que o AAC comprime a quase nada, e o microfone real grava ruído de fundo |
| Frequência do tom | 1000 Hz (500 Hz na tentativa com o erro de formato) |
| Duração de cada tom | 0,20 s (0,15 s no primeiro, que começou com o arquivo) |
| Nível | máximo de -9,2 dBFS por quadro de áudio |
| Atraso em relação à imagem | 0,48 a 0,56 s (som depois) |
| Quadros de imagem | 11 por segundo no mesmo arquivo; o som corre em tempo real |
| Pacotes trocados | 372 em 8 s; descartados 0; falhas de busca 0 |

## TikTok e WhatsApp (ticket #423)

Medido em 01/12/2026 com a variante só de leitura `0.1-41+medicao3` e a mesma imagem que pisca mais o tom de 1 kHz (o serviço de teste usado na pesquisa), com a injeção desligada e ligada. Nada foi publicado nem enviado.

- **WhatsApp: o som também não passa pelo nó que a ponte troca.** O app recebe o som por uma fila remota de áudio (PCM de 48 kHz, 16 bits, mono, a mesma do Instagram), e o contador `audioReplaced` ficou em 0 com a injeção ligada. O arquivo de vídeo sem a injeção tem AAC-LC mono 48 kHz, cerca de 63 kbps. Com a injeção ligada o vídeo **não foi salvo** ("No se pudo guardar el video"), então o som injetado não chegou a nenhum arquivo.
- **TikTok: nenhuma amostra de áudio passou pelo grafo da câmera** (a variante registra a primeira amostra de cada nó). O arquivo do clipe sem a injeção traz AAC **estéreo** 44,1 kHz, cerca de 97 kbps; o som vem de um caminho que a ponte não toca. Com a injeção ligada o clipe não foi gravado.
- **Conclusão para a spec**: a conclusão da "Resposta curta" vale para os cinco apps medidos: a injeção de som só chega à Câmera; Safari, Instagram e WhatsApp usam uma fila de áudio fora do nó trocado, e o TikTok usa outro caminho ainda. O som do WhatsApp (PCM mono 48 kHz) e o do TikTok (AAC estéreo 44,1 kHz no arquivo) têm formatos diferentes entre si e diferentes do da Câmera (AAC-LC mono 44,1 kHz).
- A chamada de vídeo do WhatsApp **não foi medida**, por regra (não ligar para ninguém).

## O que ficou sem medir

- Instagram e Safari com o som injetado em outro ponto do sistema: não existe ainda; só o microfone real foi medido, e o nível do Instagram não foi lido.
- O atraso depende do serviço de teste; a parte da fila e do codificador (cerca de 0,5 s com os dois) não foi separada.
- Chamada de vídeo (FaceTime, WhatsApp): não medida. Clipe do TikTok com a injeção ligada e nível do microfone real no TikTok e no WhatsApp: não medidos.

## Fontes

- Medidas: registro do pacote de teste no aparelho, `ffprobe`/`ffmpeg` sobre o arquivo de vídeo, página de teste no Safari.
- Código: `iphone/camera/Audio.m`, `Ganchos.m` (o nó trocado), `app/electron/services/cam-live-iphone-codificador.js` (AAC-LC, 44,1 kHz, mono, 96 kbps).
- Pesquisa anterior: `docs/pesquisas/camera-iphone/som-ambiente-coerente.md` (branch `research/som-ambiente-coerente`), que previu o caminho de cada app e deixou esta medição.
