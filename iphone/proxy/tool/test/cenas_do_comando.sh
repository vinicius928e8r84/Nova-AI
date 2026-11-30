#!/bin/sh
BIN="$1"
RAIZ="$2"
PASTA="$RAIZ/var/jb/var/mobile/Library/Preferences"
CONFIG="$PASTA/com.aquiles.novaproxy.json"
SOCKS='{"scheme":"socks5","host":"h.exemplo.com","port":1002,"user":"usr","pass":"senha","localPort":8899}'
HTTP='{"scheme":"http","host":"h.exemplo.com","port":8080,"user":"","pass":"","localPort":9000}'

sem_config() {
    rm -rf "$RAIZ/var"
}

com_config() {
    sem_config
    mkdir -p "$PASTA"
    printf '%s' "$1" > "$CONFIG"
}

cena() {
    nome=$1
    shift
    echo "== cena $nome"
    if env NOVA_RAIZ="$RAIZ" "$@" > "$RAIZ/saida.txt" 2> "$RAIZ/erro.txt"; then codigo=0; else codigo=$?; fi
    echo "saiu com $codigo"
    echo "-- stdout"
    sed 's/uid=[0-9]*/uid=N/' < "$RAIZ/saida.txt"
    echo "-- stderr"
    cat "$RAIZ/erro.txt"
}

cenas_de_uso() {
    sem_config
    cena "sem argumentos" "$BIN"
    cena "só proxy" "$BIN" proxy
    cena "subcomando que não existe" "$BIN" proxy voar
    cena "set sem a string" "$BIN" proxy set
    cena "primeiro argumento que não existe" "$BIN" outro comando
}

cenas_do_daemon() {
    sem_config
    cena "proxyd sem configuração" NOVA_SONOS=13 "$BIN" proxyd
    com_config "$SOCKS"
    cena "proxyd com configuração" "$BIN" proxyd
    com_config "$HTTP"
    cena "proxyd com outra configuração" "$BIN" proxyd
}

cenas_de_status() {
    sem_config
    cena "status sem nada" NOVA_WIFI=sem-biblioteca "$BIN" proxy status
    com_config "$SOCKS"
    cena "status com configuração e daemon parado" NOVA_WIFI=desligado "$BIN" proxy status
    cena "status com tudo ligado" NOVA_WIFI=ligado NOVA_DAEMON=no-ar \
        'NOVA_PROXIES={"HTTPEnable":1,"HTTPProxy":"127.0.0.1","HTTPPort":8899}' "$BIN" proxy status
    com_config "$HTTP"
    cena "status na porta local da configuração" NOVA_WIFI=ligado NOVA_DAEMON=no-ar "$BIN" proxy status
    cena "status com o wifi sem cliente" NOVA_WIFI=sem-cliente "$BIN" proxy status
    cena "status com o wifi sem funções" NOVA_WIFI=sem-funcoes "$BIN" proxy status
    cena "status com o wifi sem agenda" NOVA_WIFI=sem-agenda "$BIN" proxy status
}

cenas_de_rotulo_do_sistema() {
    com_config "$SOCKS"
    cena "rótulo com o proxy desligado" 'NOVA_PROXIES={"HTTPEnable":0,"HTTPProxy":"127.0.0.1","HTTPPort":8899}' "$BIN" proxy status
    cena "rótulo sem a porta" 'NOVA_PROXIES={"HTTPEnable":1,"HTTPProxy":"127.0.0.1"}' "$BIN" proxy status
    cena "rótulo com o host vazio" 'NOVA_PROXIES={"HTTPEnable":1,"HTTPProxy":"","HTTPPort":8899}' "$BIN" proxy status
    cena "rótulo com o host que não é texto" 'NOVA_PROXIES={"HTTPEnable":1,"HTTPProxy":7,"HTTPPort":8899}' "$BIN" proxy status
    cena "rótulo sem o host" 'NOVA_PROXIES={"HTTPEnable":1,"HTTPPort":8899}' "$BIN" proxy status
    cena "rótulo sem o campo de ligado" 'NOVA_PROXIES={"HTTPProxy":"127.0.0.1","HTTPPort":8899}' "$BIN" proxy status
    cena "rótulo que não é dicionário" 'NOVA_PROXIES=[1]' "$BIN" proxy status
}

cenas_de_set() {
    sem_config
    cena "set com string inválida" "$BIN" proxy set "ftp://h.exemplo.com:1002"
    cena "set com string vazia" "$BIN" proxy set ""
    cena "set sem lugar para gravar" NOVA_RAIZ="$RAIZ/saida.txt" "$BIN" proxy set "h.exemplo.com:1002:usr:senha"
    sem_config
    cena "set com o daemon que sobe no kickstart" NOVA_DAEMON=sobe NOVA_WIFI=ligado "$BIN" proxy set "socks5://h.exemplo.com:1002:usr:senha"
    cena "status depois do set" NOVA_DAEMON=no-ar NOVA_WIFI=sem-biblioteca "$BIN" proxy status
    cena "set com o daemon que sobe no bootstrap" NOVA_DAEMON=sobe-no-bootstrap NOVA_WIFI=desligado "$BIN" proxy set "http://usr:senha@h.exemplo.com:3128"
    cena "set com o daemon que não sobe" NOVA_DAEMON=nao "$BIN" proxy set "h.exemplo.com:1002"
    cena "set com o daemon já no ar" NOVA_DAEMON=no-ar NOVA_WIFI=sem-biblioteca "$BIN" proxy set "socks4a://h.exemplo.com:1080"
    cena "set que o sistema recusa" NOVA_DAEMON=sobe NOVA_SISTEMA=recusa "$BIN" proxy set "h.exemplo.com:1002"
}

cenas_de_set_com_esquema_adivinhado() {
    sem_config
    cena "set sem esquema na porta de http" NOVA_DAEMON=sobe NOVA_WIFI=ligado "$BIN" proxy set "h.exemplo.com:8080:usr:senha"
    cena "set sem esquema na porta de https" NOVA_DAEMON=sobe NOVA_WIFI=desligado "$BIN" proxy set "h.exemplo.com:1001"
    cena "set sem esquema na porta de socks" NOVA_DAEMON=sobe NOVA_WIFI=sem-funcoes "$BIN" proxy set "h.exemplo.com:1002"
    cena "set com o launchctl que falha" NOVA_DAEMON=sobe NOVA_LAUNCHCTL=falha "$BIN" proxy set "socks5://h.exemplo.com:1002"
}

cenas_de_reapply_e_clear() {
    sem_config
    cena "reapply sem configuração" "$BIN" proxy reapply
    com_config "$SOCKS"
    cena "reapply com o daemon que sobe" NOVA_DAEMON=sobe "$BIN" proxy reapply
    cena "reapply que o sistema recusa" NOVA_DAEMON=sobe NOVA_SISTEMA=recusa "$BIN" proxy reapply
    com_config "$HTTP"
    cena "reapply na porta local da configuração" NOVA_DAEMON=no-ar "$BIN" proxy reapply
    cena "clear" "$BIN" proxy clear
    cena "clear que o sistema recusa" NOVA_SISTEMA=recusa "$BIN" proxy clear
}

cenas_de_check() {
    sem_config
    cena "check sem o daemon" "$BIN" proxy check
    cena "check do sistema sem o daemon" "$BIN" proxy check system
    cena "check com o ip" NOVA_DAEMON=no-ar 'NOVA_IP=203.0.113.7
' "$BIN" proxy check
    cena "check do sistema com o ip" NOVA_DAEMON=no-ar NOVA_IP=203.0.113.9 "$BIN" proxy check system
    cena "check com outro argumento" NOVA_DAEMON=no-ar NOVA_IP=203.0.113.9 "$BIN" proxy check outro
    cena "check sem resposta" NOVA_DAEMON=no-ar NOVA_IP= "$BIN" proxy check
    cena "check com erro de rede" NOVA_DAEMON=no-ar NOVA_IP=erro "$BIN" proxy check
    com_config "$HTTP"
    cena "check na porta local da configuração" NOVA_DAEMON=no-ar NOVA_IP=203.0.113.7 "$BIN" proxy check
}

cenas_de_uso
cenas_do_daemon
cenas_de_status
cenas_de_rotulo_do_sistema
cenas_de_set
cenas_de_set_com_esquema_adivinhado
cenas_de_reapply_e_clear
cenas_de_check
