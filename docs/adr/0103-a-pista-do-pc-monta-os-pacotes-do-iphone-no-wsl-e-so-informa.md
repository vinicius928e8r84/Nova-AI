# A pista do PC monta os pacotes do iPhone no WSL e só informa; quem fecha o merge continua sendo o Mac

O iPhone 8 ligado por USB no PC passa a ser uma segunda pista de prova da câmera, que roda em paralelo com o Mac (issue 427). Até aqui o lote `windows` pulava os itens do iPhone porque o PC não montava os pacotes.

O que muda: o lote `windows` clona a main e o head no WSL (Ubuntu, `~/nova-lote-wsl`), monta os quatro pacotes com o mesmo `iphone/retrato/montar-pacotes.sh` do Mac e roda a prova do iPhone de sempre (guardar o pacote instalado, instalar main e head, comparar os comandos, respring, devolver o anterior). O Theos, o SDK 16.5 e o `ldid` estão nas mesmas versões do Mac; a toolchain é a de Linux (clang 11), porque a do Mac é o clang da Apple.

O que não muda:

- **A regra das pistas.** Só o Mac condiciona o merge. O resultado do Windows é registrado e nunca bloqueia, inclusive o dos itens do iPhone. A exceção do roteiro `Plataformas: windows` continua valendo; a diferença é que os pacotes do iPhone passam a poder passar nela em vez de ficar sempre como pulados.
- **As travas.** O PC segura só `/tmp/iphone8-pc.lock` na VPS; o Mac, só `/tmp/fm-mac.lock`. Nenhuma pista pega a trava da outra, então as duas rodam ao mesmo tempo, cada uma no seu aparelho.
- **Os lotes do Mac.** O caminho do Mac não foi mexido: sem `maquina.pacotes`, o lote monta no clone da própria máquina.

O iPhone 8 do PC é um aparelho de prova limpo: não tem nenhum pacote nosso instalado, então a prova guarda só a configuração e a volta remove o pacote. Para os pacotes que dependem de `mobilesubstrate` (câmera e modelo) ele recebeu uma vez o ElleKit 1.2 rootless, do repositório oficial `ellekit.space` (sha256 do `.deb`: `e21dc91bdc1be193dc915daecfff45256239b4fe583a36861e662ab1f43906dc`), a mesma versão do iPhone 8 Plus do Mac. Mais nada foi mudado no aparelho.

Os `.deb` do PC não são bit a bit os do Mac: os binários saem de compiladores diferentes (o código de máquina e alguns símbolos do runtime de Objective-C mudam), e os `plist` ficam em binário pelo `plistutil` em vez do `plutil`. Os arquivos, os modos, o `control` (menos o `Installed-Size`), as bibliotecas ligadas, os símbolos exportados, os direitos da assinatura e os arquivos que não são binário nem `plist` são os mesmos; o retrato do pacote (`iphone/retrato`) lista cada diferença. Por isso a prova no PC diz que o pacote do head instala e responde igual ao da main montados no PC, e não que o binário é o que o Mac instalaria.
