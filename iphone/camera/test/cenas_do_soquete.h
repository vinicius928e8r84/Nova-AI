#import <poll.h>

static NSString *caminhoDoServidor(void) {
    return [NSString stringWithFormat:@"/var/tmp/.nb-teste-%d.sock", getpid()];
}

static int abrirServidor(void) {
    NSString *caminho = caminhoDoServidor();
    unlink(caminho.UTF8String);
    int escuta = socket(AF_UNIX, SOCK_STREAM, 0);
    struct sockaddr_un endereco;
    memset(&endereco, 0, sizeof(endereco));
    endereco.sun_family = AF_UNIX;
    strlcpy(endereco.sun_path, caminho.UTF8String, sizeof(endereco.sun_path));
    int ligado = bind(escuta, (struct sockaddr *)&endereco, sizeof(endereco));
    return ligado == 0 && listen(escuta, 1) == 0 ? escuta : -1;
}

static void lerPedido(int cliente, NSMutableData *pedido) {
    uint8_t buffer[1024];
    NSData *fim = [@"\r\n\r\n" dataUsingEncoding:NSUTF8StringEncoding];
    while ([pedido rangeOfData:fim options:0 range:NSMakeRange(0, pedido.length)].location == NSNotFound) {
        ssize_t lidos = recv(cliente, buffer, sizeof(buffer), 0);
        if (lidos <= 0) return;
        [pedido appendBytes:buffer length:(size_t)lidos];
    }
}

static void servirUmaVez(int escuta, NSDictionary *cena, NSMutableData *pedido) {
    struct pollfd espera = {.fd = escuta, .events = POLLIN};
    if (poll(&espera, 1, 500) <= 0) return;
    int cliente = accept(escuta, NULL, NULL);
    int semSinal = 1;
    setsockopt(cliente, SOL_SOCKET, SO_NOSIGPIPE, &semSinal, sizeof(semSinal));
    lerPedido(cliente, pedido);
    for (NSData *parte in cena[@"partes"]) {
        send(cliente, parte.bytes, parte.length, 0);
        [NSThread sleepForTimeInterval:[cena[@"pausa"] doubleValue]];
    }
    [NSThread sleepForTimeInterval:[cena[@"segurar"] doubleValue]];
    close(cliente);
}

static NSData *buscarNoServidor(NSDictionary *cena, NSMutableData *pedido) {
    int escuta = abrirServidor();
    dispatch_semaphore_t terminou = dispatch_semaphore_create(0);
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_DEFAULT, 0), ^{
        servirUmaVez(escuta, cena, pedido);
        dispatch_semaphore_signal(terminou);
    });
    NSData *corpo = httpGetOverUnix(caminhoDoServidor(), cena[@"pedido"], [cena[@"prazo"] doubleValue],
                                    [cena[@"maximo"] unsignedIntegerValue]);
    dispatch_semaphore_wait(terminou, DISPATCH_TIME_FOREVER);
    close(escuta);
    unlink(caminhoDoServidor().UTF8String);
    return corpo;
}

static NSData *bytes(NSString *texto) {
    return [texto dataUsingEncoding:NSUTF8StringEncoding];
}

static NSData *resposta(NSString *estado, NSString *cabecalhoExtra, NSData *corpo) {
    NSMutableData *total = [bytes([NSString stringWithFormat:@"%@\r\n%@\r\n", estado, cabecalhoExtra]) mutableCopy];
    [total appendData:corpo];
    return total;
}

static NSData *corpoDe(NSUInteger tamanho) {
    return bytes([@"" stringByPaddingToLength:tamanho withString:@"0123456789" startingAtIndex:0]);
}

static NSDictionary *cena(NSString *nome, NSArray<NSData *> *partes, NSData *esperado, NSDictionary *ajustes) {
    NSMutableDictionary *montada = [@{
        @"nome": nome, @"partes": partes, @"esperado": esperado ?: [NSNull null], @"pedido": @"/quadro.jpg",
        @"pausa": @0, @"segurar": @0, @"prazo": @1.0, @"maximo": @100000
    } mutableCopy];
    [montada addEntriesFromDictionary:ajustes];
    return montada;
}

static NSArray *cenasDaResposta(void) {
    NSData *abc = bytes(@"abc");
    NSString *cabecalhoLongo = [@"X: " stringByPaddingToLength:4000 withString:@"a" startingAtIndex:0];
    NSString *cabecalhoGigante = [@"X: " stringByPaddingToLength:5000 withString:@"a" startingAtIndex:0];
    return @[
        cena(@"200 com HTTP/1.0", @[resposta(@"HTTP/1.0 200 OK", @"", abc)], abc, @{}),
        cena(@"200 com HTTP/1.1", @[resposta(@"HTTP/1.1 200 OK", @"", abc)], abc, @{}),
        cena(@"200 sem corpo", @[resposta(@"HTTP/1.0 200 OK", @"", [NSData data])], [NSData data], @{}),
        cena(@"404", @[resposta(@"HTTP/1.0 404 Not Found", @"", abc)], nil, @{}),
        cena(@"500", @[resposta(@"HTTP/1.1 500 Error", @"", abc)], nil, @{}),
        cena(@"sem fim de cabeçalho", @[bytes(@"HTTP/1.0 200 OK\r\nsem fim")], nil, @{}),
        cena(@"cabeçalho de 4000 bytes", @[resposta(@"HTTP/1.0 200 OK", [cabecalhoLongo stringByAppendingString:@"\r\n"], abc)], abc, @{}),
        cena(@"cabeçalho de 5000 bytes", @[resposta(@"HTTP/1.0 200 OK", [cabecalhoGigante stringByAppendingString:@"\r\n"], abc)], nil, @{}),
        cena(@"em duas partes", @[bytes(@"HTTP/1.0 200 OK\r\n\r\nab"), bytes(@"cd")], bytes(@"abcd"), @{@"pausa": @0.1})
    ];
}

static NSArray *cenasDoTamanho(void) {
    NSData *dez = corpoDe(10);
    NSData *grande = corpoDe(20000);
    return @[
        cena(@"corpo igual ao máximo", @[resposta(@"HTTP/1.0 200 OK", @"", dez)], dez, @{@"maximo": @10}),
        cena(@"corpo acima do máximo", @[resposta(@"HTTP/1.0 200 OK", @"", corpoDe(11))], nil, @{@"maximo": @10}),
        cena(@"corpo maior que o buffer", @[resposta(@"HTTP/1.0 200 OK", @"", grande)], grande, @{@"maximo": @30000}),
        cena(@"corpo enorme", @[resposta(@"HTTP/1.0 200 OK", @"", corpoDe(100000))], nil, @{@"maximo": @1000}),
        cena(@"pedido de 256 caracteres", @[resposta(@"HTTP/1.0 200 OK", @"", dez)], dez,
             @{@"pedido": [@"/" stringByPaddingToLength:256 withString:@"a" startingAtIndex:0]}),
        cena(@"pedido de 257 caracteres", @[resposta(@"HTTP/1.0 200 OK", @"", dez)], nil,
             @{@"pedido": [@"/" stringByPaddingToLength:257 withString:@"a" startingAtIndex:0]}),
        cena(@"pedido vazio", @[resposta(@"HTTP/1.0 200 OK", @"", dez)], nil, @{@"pedido": @""}),
        cena(@"servidor que não responde", @[], nil, @{@"segurar": @0.6, @"prazo": @0.2})
    ];
}

static void conferirCenasDoSoquete(NSString *grupo, NSArray *cenas) {
    for (NSDictionary *cena in cenas) {
        NSMutableData *pedido = [NSMutableData data];
        NSData *obtido = buscarNoServidor(cena, pedido);
        id esperado = [cena[@"esperado"] isEqual:[NSNull null]] ? nil : cena[@"esperado"];
        conferirIgual([NSString stringWithFormat:@"soquete %@: %@", grupo, cena[@"nome"]], obtido, esperado);
    }
}

static void pedidoDoSoquete(void) {
    NSMutableData *pedido = [NSMutableData data];
    NSData *abc = bytes(@"abc");
    buscarNoServidor(cena(@"pedido", @[resposta(@"HTTP/1.0 200 OK", @"", abc)], abc, @{@"pedido": @"/s/x/frame.jpg"}), pedido);
    NSString *texto = [[NSString alloc] initWithData:pedido encoding:NSUTF8StringEncoding];
    conferirIgual(@"soquete pedido: o texto enviado", texto, @"GET /s/x/frame.jpg HTTP/1.0\r\nHost: localhost\r\nConnection: close\r\n\r\n");
}

static void soqueteSemConexao(void) {
    NSString *semServidor = [NSString stringWithFormat:@"/var/tmp/.nb-sem-servidor-%d.sock", getpid()];
    conferirIgual(@"soquete: ninguém escutando", httpGetOverUnix(semServidor, @"/x", 0.5, 100), nil);
}

static void cenasDoSoquete(void) {
    conferirCenasDoSoquete(@"resposta", cenasDaResposta());
    conferirCenasDoSoquete(@"tamanho", cenasDoTamanho());
    pedidoDoSoquete();
    soqueteSemConexao();
}
