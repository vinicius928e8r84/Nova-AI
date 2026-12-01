# No Mac o app se atualiza por um atualizador próprio, com assinatura nossa

A Squirrel.Mac, que o `electron-updater` usa no Mac, só instala sobre um app assinado com Developer ID. O Nova no Mac tem assinatura ad hoc, então ela recusa. Decisão do dono em 30/11 (issue 382): no Mac o app se atualiza por um caminho nosso; no Windows nada muda.

O que o atualizador do Mac faz (`app/electron/services/atualizador-mac.js` e vizinhos):

- Acha e baixa pelo mesmo feed de antes, usando o `electron-updater` só para ler o `latest-mac.yml` e baixar o `.zip`. A classe do Mac herda de `AppUpdater` e troca o download e a instalação; os seis eventos e os canais IPC são os mesmos.
- Confere o pacote com uma assinatura Ed25519 nossa. A chave pública vai dentro do app (`atualizacao-chave-publica.pem`); a privada fica só onde o release é feito. A assinatura cobre a versão, o SHA-512 e o tamanho do zip, calculados pelo app no arquivo que baixou. O `sha512` do feed não vale como prova: quem controla o feed controla o zip e o `sha512`.
- O `<pacote>.zip.sig` fica ao lado do `.zip`. Sem ele, ou com assinatura que não confere, o pacote é apagado e o app segue como estava.
- Extrai com `ditto` numa pasta `.nova-atualizacao-<versão>` ao lado do app instalado (mesmo volume, para a troca ser um `mv`). Sem permissão de escrita nessa pasta, o app avisa e não baixa nada.
- Ao instalar, `atualizador-mac-troca.sh` roda como tarefa do launchd (`launchctl submit`), fora do processo do app, porque um filho do app morre junto com ele no Mac: espera o processo fechar (até 2 minutos), move o app antigo para a pasta de trabalho, move o novo para o lugar, tira `com.apple.quarantine`, reabre e remove a própria tarefa do launchd. Se o launchd recusar a tarefa, o app não fecha e mostra o erro. Se um passo falhar, devolve o antigo, reabre e deixa a mensagem em `atualizacao-falhou.txt` na pasta de dados; a próxima busca de atualização mostra essa mensagem uma vez.

O que ficou de fora de propósito: instalar ao fechar o app por conta própria (o `autoInstallOnAppQuit` do Mac antigo). Só o botão "instalar" troca o app, porque o fechamento do Nova passa por `app.exit` em alguns caminhos e o script reabriria um app que a pessoa quis fechar.

Rotação da chave: gerar outra com `scripts/atualizacao/gerar-chave.js`, publicar um app com a chave nova e só então assinar com ela; quem ainda tem o app com a chave antiga precisa instalar o app novo à mão uma vez.
