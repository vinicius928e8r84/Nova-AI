# O Nova não tem mais assistente: fica a criação de vídeo com IA e a câmera

O dono decidiu (02/12/2026, issue 498) que o assistente sai inteiro do Nova: conversa com a IA, voz de entrada e de saída, painel "Cérebro" com o "Grafo Neural Universal" e a ferramenta de gerenciar arquivos. Fica a criação de vídeo com IA e a câmera, inclusive o iPhone, no uso e no controle.

Esta decisão substitui a [0070](0070-o-gemini-do-nova-usa-a-sessao-do-google-do-usuario-e-nao-chave-de-api.md): o `gemini-browser-engine`, que abria a sessão do Google do usuário, saiu com o assistente. O Gemini que fica é o da chave de API, usado pelo Kling Veo (`podeGerarComIa`) e pelo pipeline do YouTube.

O que fica por depender dele, e por quê:

- **`get-gemini-token` e `save-gemini-token`**: o Kling Veo lê a chave por `app.getGeminiToken()`; a tela de Ajustes guarda só essa chave, a licença, o YouTube e o "sobre".
- **`main.voz.js` (`preview-voice`) e o `edge-tts`**: o modal de vídeo ouve a voz antes de gerar. Por isso o Python embutido continua nos pacotes, só com o `edge_tts`; `SpeechRecognition` e `sounddevice` só serviam à voz de entrada e saíram.
- **`Documentos/Nova_Vault`**: é a pasta do estoque e da fazenda de navegadores, não do Cérebro.

As pastas e arquivos que o assistente criou no computador do usuário (`Documentos/Nova Data`, histórico, notas, memórias) não são apagados pelo app.

O empacotador do Python portátil do Mac (`distribuicao/empacotar-python.py`) deixou de copiar o PortAudio e de reescrever o `sounddevice.py`, e o `run-python` deixou de exportar `NOVA_PYTHON_RUNTIME`: só o microfone do assistente usava os três.
