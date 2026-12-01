# O estado do app fica em `userData`, nunca dentro do bundle

Todo arquivo que o app cria em tempo de execução (configurações, chaves, dados do usuário) vai para a pasta `userData`, nunca dentro do `.app`: escrever dentro do bundle quebraria a assinatura de código do macOS.
