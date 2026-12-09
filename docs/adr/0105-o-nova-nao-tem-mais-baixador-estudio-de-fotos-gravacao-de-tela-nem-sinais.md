# O Nova não tem mais Baixador, Estúdio de fotos, Gravação de tela nem Sinais de negociação

O dono decidiu (issue 514) que quatro funções saem do Nova, na linha da [0104](0104-o-nova-nao-tem-mais-assistente-so-video-com-ia-e-camera.md): o Baixador (BAIXADOR NOVA e o aviso flutuante de download), o Estúdio de fotos, a Gravação de tela (o modal "Gravador Nova" e o gravador embutido na Fazenda de Navegadores) e os Sinais de negociação. Fica a criação de vídeo com IA (Kling, Veo, Nova Studio, voz para vídeo, envio ao YouTube) e a câmera, inclusive o iPhone.

Como na 0104, as telas moram só no bundle minificado. A interface sai por um passo novo do aplicador (`sem-baixador-fotos-gravador-e-sinais` em `interface/aplicar-patches.py`, com os 53 cortes em `interface/sem-funcoes-sem-uso/baixador_fotos_gravador_e_sinais.py`), e o bundle sai byte a byte igual ao que o aplicador produz.

O que saiu do processo principal:

- Os canais `get-ytdl-stats`, `start-autonomous-download`, `smart-ytdl-check-confirm`, `start-manual-download`, `cancel-manual-download`, `open-downloader-folder` e `screen-recorder:save`, e as chaves `onOpenDownloader`, `onYtFloatingDownload` e `screenRecorder` da ponte do preload.
- O `ytdlp-manager` (com `ytdlp-pedido` e `ytdlp-saida`), o controlador `ytdlp` da janela e o `yt-dlp` da lista de ferramentas encerradas no desligamento.
- A extensão `nova-grab-extension`, que nenhum código do app carregava.
- Os pacotes `youtube-dl-exec`, `yt-search` e `fix-webm-duration`, e o `yt-dlp` dos insumos de release (Windows e Mac). Com o `youtube-dl-exec` some também o `preinstall` que exigia Python 3.11 no `npm install`.

O que fica por ser de outra função, e por quê:

- **`screen-recorder:get-sources`** (`listarFontesDoGravador` e o `desktopCapturer`): a tela do CAM LIVE (`dist/cam-live-fontes.js`, `dist/cam-live-modais.js`) lista as telas por esse canal. Mesmo nome, mesmo comportamento; só o `save` saiu.
- **ffmpeg e `tool-paths`**: a câmera falsa e a ponte de câmera usam.
- **`clipboard-read` e `set-clipboard`**: canais genéricos com teste próprio. O único uso de `clipboard-read` na interface era o monitor de área de transferência do Baixador, mas o canal não é do Baixador.
- **Kling, YouTube e voz em `main.youtube.js` e `main.voz.js`**: o arquivo do Baixador dividia o espaço com o envio ao YouTube; só o código do Baixador saiu.

Arquivos que o Baixador gravou na pasta Downloads do usuário e as gravações de tela salvas não são apagados pelo app.
