#pragma once
#include <spawn.h>
#include <sys/types.h>

typedef struct {
    pid_t *pid;
    const char *caminho;
    char *const *argv;
} PedidoDeSpawn;

int spawn_do_palco(PedidoDeSpawn pedido);

#define posix_spawn(pid, caminho, acoes, atributos, argv, envp) spawn_do_palco((PedidoDeSpawn){ pid, caminho, argv })
