static NSData *controleSimulado;

static NSData *lerControleSimulado(id classe, SEL metodo, NSString *caminho) {
    BOOL ehOControle = [caminho isEqualToString:@"/var/tmp/obs-graph-bridge-control.json"];
    return ehOControle ? controleSimulado : nil;
}

static void lerControleCom(NSData *conteudo) {
    controleSimulado = conteudo;
    Method leitura = class_getClassMethod([NSData class], @selector(dataWithContentsOfFile:));
    IMP original = method_setImplementation(leitura, (IMP)lerControleSimulado);
    readControl();
    method_setImplementation(leitura, original);
}

static void conferirIgual(NSString *nome, id obtido, id esperado) {
    BOOL igual = obtido == esperado || [obtido isEqual:esperado];
    conferir(nome, igual, YES);
    if (!igual) printf("  obtido: %s\n  esperado: %s\n", [obtido description].UTF8String, [esperado description].UTF8String);
}

static NSNumber *emSegundos(NSTimeInterval deslocamento) {
    return @([[NSDate date] timeIntervalSince1970] + deslocamento);
}

static NSString *urlComCaminho(NSString *enderecoBase, NSString *hex) {
    return [NSString stringWithFormat:@"%@/s/%@/frame.jpg", enderecoBase, hex];
}

static NSString *hexDoControle(void) {
    return @"0123456789abcdef0123456789abcdef";
}

static NSMutableDictionary *controleValido(void) {
    return [@{
        @"mode": @"inject",
        @"url": urlComCaminho(@"http://camera.invalid", hexDoControle()),
        @"socket": @"/var/tmp/.nb-0123.sock",
        @"expiresAt": emSegundos(60),
        @"appIDs": @[@"teste.camera"]
    } mutableCopy];
}

static NSData *controleCom(NSDictionary *mudancas) {
    NSMutableDictionary *controle = controleValido();
    [mudancas enumerateKeysAndObjectsUsingBlock:^(id chave, id valor, BOOL *parar) {
        if ([valor isEqual:[NSNull null]]) [controle removeObjectForKey:chave];
        else controle[chave] = valor;
    }];
    return [NSJSONSerialization dataWithJSONObject:controle options:0 error:nil];
}

static NSString *resumoDoControle(void) {
    NSArray *apps = [g_allowedAppIDs.allObjects sortedArrayUsingSelector:@selector(compare:)];
    return [NSString stringWithFormat:@"on=%d apps=%@ cont=%d fps=%d porta=%@ socket=%@",
            g_enabled, [apps componentsJoinedByString:@","], g_continuous, g_frameRate,
            g_remoteQueuePortType ?: @"-", g_socket ?: @"-"];
}

static NSString *opcoesDoControle(void) {
    return [NSString stringWithFormat:@"direta=%d video=%d audio=%d foto=%d previa=%d",
            g_directRecording, g_videoInjection, g_audioInjection, g_photoPrepareBypass, g_previewOnly];
}

static void conferirCasos(NSString *grupo, NSArray *casos) {
    for (NSArray *caso in casos) {
        lerControleCom(controleCom(caso[1]));
        conferirIgual([NSString stringWithFormat:@"controle %@: %@", grupo, caso[0]], resumoDoControle(), caso[2]);
    }
}

static NSString *aceito(NSString *apps, NSString *porta, NSString *socket) {
    return [NSString stringWithFormat:@"on=1 apps=%@ cont=0 fps=5 porta=%@ socket=%@", apps, porta, socket];
}

static NSString *recusado(void) {
    return @"on=0 apps= cont=0 fps=5 porta=- socket=-";
}

static void controleDoPrazo(void) {
    NSString *continuo = @"on=1 apps=teste.camera cont=1 fps=5 porta=PortTypeBack socket=/var/tmp/.nb-0123.sock";
    NSString *padrao = aceito(@"teste.camera", @"PortTypeBack", @"/var/tmp/.nb-0123.sock");
    conferirCasos(@"prazo", @[
        @[@"concessão válida", @{}, padrao],
        @[@"vencida", @{@"expiresAt": emSegundos(-1)}, recusado()],
        @[@"120 segundos ainda vale", @{@"expiresAt": emSegundos(120)}, padrao],
        @[@"121 segundos não vale", @{@"expiresAt": emSegundos(121)}, recusado()],
        @[@"contínua vencida vale", @{@"continuous": @YES, @"expiresAt": emSegundos(-500)}, continuo],
        @[@"contínua com 1.000 segundos vale", @{@"continuous": @YES, @"expiresAt": emSegundos(1000)}, continuo],
        @[@"contínua sem prazo", @{@"continuous": @YES, @"expiresAt": [NSNull null]}, recusado()],
        @[@"prazo que não é número", @{@"expiresAt": @"amanhã"}, recusado()],
        @[@"modo observe", @{@"mode": @"observe"}, recusado()],
        @[@"sem modo", @{@"mode": [NSNull null]}, recusado()]
    ]);
}

static void controleDoEndereco(void) {
    NSString *tcp = urlComCaminho(@"http://127.0.0.1:8080", hexDoControle());
    NSString *semSocket = aceito(@"teste.camera", @"PortTypeBack", @"-");
    conferirCasos(@"endereço", @[
        @[@"token errado", @{@"url": @"http://camera.invalid/s/zz/frame.jpg"}, recusado()],
        @[@"esquema https", @{@"url": urlComCaminho(@"https://camera.invalid", hexDoControle())}, recusado()],
        @[@"socket fora das pastas", @{@"socket": @"/tmp/.nb-0123.sock"}, recusado()],
        @[@"sem socket e sem porta local", @{@"socket": [NSNull null]}, recusado()],
        @[@"porta local sem socket", @{@"url": tcp, @"socket": [NSNull null]}, semSocket],
        @[@"porta local com socket inválido", @{@"url": tcp, @"socket": @"/tmp/x"}, semSocket],
        @[@"porta 1023", @{@"url": urlComCaminho(@"http://127.0.0.1:1023", hexDoControle()), @"socket": [NSNull null]}, recusado()],
        @[@"porta 1024", @{@"url": urlComCaminho(@"http://127.0.0.1:1024", hexDoControle()), @"socket": [NSNull null]}, semSocket],
        @[@"porta 65535", @{@"url": urlComCaminho(@"http://127.0.0.1:65535", hexDoControle()), @"socket": [NSNull null]}, semSocket],
        @[@"endereço local por nome", @{@"url": urlComCaminho(@"http://localhost:8080", hexDoControle()), @"socket": [NSNull null]}, recusado()]
    ]);
}

static void controleDosAplicativos(void) {
    NSMutableArray *dezesseis = [NSMutableArray array];
    for (int i = 1; i <= 17; i++) [dezesseis addObject:[NSString stringWithFormat:@"a%02d", i]];
    NSString *camera = @"com.apple.camera";
    NSString *longo = [@"" stringByPaddingToLength:128 withString:@"x" startingAtIndex:0];
    conferirCasos(@"aplicativos", @[
        @[@"16 aplicativos",
          @{@"appIDs": [dezesseis subarrayWithRange:NSMakeRange(0, 16)]},
          aceito(@"a01,a02,a03,a04,a05,a06,a07,a08,a09,a10,a11,a12,a13,a14,a15,a16", @"PortTypeBack", @"/var/tmp/.nb-0123.sock")],
        @[@"17 aplicativos", @{@"appIDs": dezesseis}, recusado()],
        @[@"17 aplicativos com a Câmera singular", @{@"appIDs": dezesseis, @"appID": camera},
          aceito(camera, @"PortTypeBack", @"/var/tmp/.nb-0123.sock")],
        @[@"lista vazia com a Câmera singular", @{@"appIDs": @[], @"appID": camera},
          aceito(camera, @"PortTypeBack", @"/var/tmp/.nb-0123.sock")],
        @[@"singular que não é a Câmera", @{@"appIDs": [NSNull null], @"appID": @"outro.app"}, recusado()],
        @[@"sem aplicativo nenhum", @{@"appIDs": [NSNull null]}, recusado()],
        @[@"itens inválidos ficam de fora", @{@"appIDs": @[@"", longo, @5, @"bom.app"]},
          aceito(@"bom.app", @"PortTypeBack", @"/var/tmp/.nb-0123.sock")],
        @[@"só itens inválidos", @{@"appIDs": @[@"", longo, @5]}, recusado()]
    ]);
}

static void controleDaTaxaDeQuadros(void) {
    conferirCasos(@"quadros por segundo", @[
        @[@"22", @{@"frameRate": @22}, @"on=1 apps=teste.camera cont=0 fps=22 porta=PortTypeBack socket=/var/tmp/.nb-0123.sock"],
        @[@"zero sobe para 1", @{@"frameRate": @0}, @"on=1 apps=teste.camera cont=0 fps=1 porta=PortTypeBack socket=/var/tmp/.nb-0123.sock"],
        @[@"100 desce para 30", @{@"frameRate": @100}, @"on=1 apps=teste.camera cont=0 fps=30 porta=PortTypeBack socket=/var/tmp/.nb-0123.sock"],
        @[@"12,7 vira 12", @{@"frameRate": @12.7}, @"on=1 apps=teste.camera cont=0 fps=12 porta=PortTypeBack socket=/var/tmp/.nb-0123.sock"],
        @[@"texto vira 5", @{@"frameRate": @"30"}, aceito(@"teste.camera", @"PortTypeBack", @"/var/tmp/.nb-0123.sock")],
        @[@"vale mesmo com a concessão recusada", @{@"frameRate": @22, @"mode": @"observe"}, @"on=0 apps= cont=0 fps=22 porta=- socket=-"]
    ]);
}

static void controleDaPortaRemota(void) {
    NSString *sessenta4 = [@"" stringByPaddingToLength:64 withString:@"p" startingAtIndex:0];
    NSString *sessenta5 = [@"" stringByPaddingToLength:65 withString:@"p" startingAtIndex:0];
    conferirCasos(@"porta remota", @[
        @[@"troca a porta", @{@"remoteQueuePortType": @"PortTypeFront"}, aceito(@"teste.camera", @"PortTypeFront", @"/var/tmp/.nb-0123.sock")],
        @[@"texto vazio fica na traseira", @{@"remoteQueuePortType": @""}, aceito(@"teste.camera", @"PortTypeBack", @"/var/tmp/.nb-0123.sock")],
        @[@"64 caracteres", @{@"remoteQueuePortType": sessenta4}, aceito(@"teste.camera", sessenta4, @"/var/tmp/.nb-0123.sock")],
        @[@"65 caracteres", @{@"remoteQueuePortType": sessenta5}, aceito(@"teste.camera", @"PortTypeBack", @"/var/tmp/.nb-0123.sock")],
        @[@"número", @{@"remoteQueuePortType": @7}, aceito(@"teste.camera", @"PortTypeBack", @"/var/tmp/.nb-0123.sock")],
        @[@"concessão recusada", @{@"remoteQueuePortType": @"PortTypeFront", @"mode": @"observe"}, recusado()]
    ]);
}

static void controleDasOpcoes(void) {
    NSDictionary *todas = @{@"directRecording": @YES, @"videoInjection": @YES, @"audioInjection": @YES,
                            @"photoPrepareBypass": @YES, @"previewOnly": @YES};
    lerControleCom(controleCom(todas));
    conferirIgual(@"controle opções: todas ligadas", opcoesDoControle(), @"direta=1 video=1 audio=1 foto=1 previa=1");
    lerControleCom(controleCom(@{@"videoInjection": @YES}));
    conferirIgual(@"controle opções: só o vídeo", opcoesDoControle(), @"direta=0 video=1 audio=0 foto=0 previa=0");
    lerControleCom(controleCom(@{@"audioInjection": @YES, @"previewOnly": @YES}));
    conferirIgual(@"controle opções: áudio e prévia", opcoesDoControle(), @"direta=0 video=0 audio=1 foto=0 previa=1");
    lerControleCom(controleCom(@{@"directRecording": @YES, @"photoPrepareBypass": @YES}));
    conferirIgual(@"controle opções: gravação direta e foto", opcoesDoControle(), @"direta=1 video=0 audio=0 foto=1 previa=0");
    NSMutableDictionary *recusada = [todas mutableCopy];
    recusada[@"mode"] = @"observe";
    lerControleCom(controleCom(recusada));
    conferirIgual(@"controle opções: concessão recusada desliga todas", opcoesDoControle(), @"direta=0 video=0 audio=0 foto=0 previa=0");
}

static NSData *controleComPreenchimento(NSUInteger tamanho) {
    NSMutableDictionary *controle = controleValido();
    controle[@"p"] = @"";
    NSUInteger base = [NSJSONSerialization dataWithJSONObject:controle options:0 error:nil].length;
    controle[@"p"] = [@"" stringByPaddingToLength:tamanho - base withString:@"p" startingAtIndex:0];
    return [NSJSONSerialization dataWithJSONObject:controle options:0 error:nil];
}

static void controleDoArquivo(void) {
    NSString *padrao = aceito(@"teste.camera", @"PortTypeBack", @"/var/tmp/.nb-0123.sock");
    NSData *ate2048 = controleComPreenchimento(2048);
    NSData *com2049 = controleComPreenchimento(2049);
    lerControleCom(ate2048);
    conferirIgual(@"controle arquivo: 2048 bytes", @(ate2048.length), @2048);
    conferirIgual(@"controle arquivo: 2048 bytes valem", resumoDoControle(), padrao);
    lerControleCom(com2049);
    conferirIgual(@"controle arquivo: 2049 bytes não valem", resumoDoControle(), recusado());
    lerControleCom([@"{" dataUsingEncoding:NSUTF8StringEncoding]);
    conferirIgual(@"controle arquivo: JSON quebrado", resumoDoControle(), recusado());
    lerControleCom([@"[1,2]" dataUsingEncoding:NSUTF8StringEncoding]);
    conferirIgual(@"controle arquivo: lista no lugar do objeto", resumoDoControle(), recusado());
    lerControleCom([NSData data]);
    conferirIgual(@"controle arquivo: vazio", resumoDoControle(), recusado());
    lerControleCom(nil);
    conferirIgual(@"controle arquivo: ausente", resumoDoControle(), recusado());
}

static NSString *estadoDosEfeitos(void) {
    OBSBridgeContext *contexto = [g_contexts.allValues firstObject];
    return [NSString stringWithFormat:@"fila=%lu seq=%llu foto=%@ fluxo=%@", (unsigned long)g_audioPackets.count,
            g_audioSequence, contexto.pendingPhotoSettings ?: @"-", contexto.pendingPhotoStream ?: @"-"];
}

static void prepararEfeitos(void) {
    OBSBridgeContext *contexto = [OBSBridgeContext new];
    contexto.pendingPhotoSettings = @"ajustes";
    contexto.pendingPhotoStream = @"fluxo";
    g_contexts = [NSMutableDictionary dictionaryWithObject:contexto forKey:[NSValue valueWithPointer:(__bridge void *)contexto]];
    g_audioPackets = [NSMutableArray arrayWithObjects:[NSData data], [NSData data], nil];
    g_audioSequence = 7;
}

static void controleDosEfeitos(void) {
    NSMutableDictionary<NSValue *, id> *contextosAntes = g_contexts;
    NSMutableArray<NSData *> *filaAntes = g_audioPackets;
    unsigned long long sequenciaAntes = g_audioSequence;
    prepararEfeitos();
    lerControleCom(controleCom(@{@"audioInjection": @YES, @"photoPrepareBypass": @YES}));
    conferirIgual(@"controle efeitos: injeção e foto ligadas mantêm tudo", estadoDosEfeitos(), @"fila=2 seq=7 foto=ajustes fluxo=fluxo");
    lerControleCom(controleCom(@{@"photoPrepareBypass": @YES}));
    conferirIgual(@"controle efeitos: sem injeção de áudio esvazia a fila", estadoDosEfeitos(), @"fila=0 seq=0 foto=ajustes fluxo=fluxo");
    prepararEfeitos();
    lerControleCom(controleCom(@{@"audioInjection": @YES}));
    conferirIgual(@"controle efeitos: sem a foto preparada esquece o pedido", estadoDosEfeitos(), @"fila=2 seq=7 foto=- fluxo=-");
    prepararEfeitos();
    lerControleCom(controleCom(@{@"mode": @"observe"}));
    conferirIgual(@"controle efeitos: concessão recusada limpa os dois", estadoDosEfeitos(), @"fila=0 seq=0 foto=- fluxo=-");
    g_contexts = contextosAntes;
    g_audioPackets = filaAntes;
    g_audioSequence = sequenciaAntes;
}

static void aplicativoPermitido(void) {
    NSSet *antes = g_allowedAppIDs;
    g_allowedAppIDs = [NSSet setWithObject:@"teste.camera"];
    conferirIgual(@"aplicativo: da lista", @(appAllowed(@"teste.camera")), @YES);
    conferirIgual(@"aplicativo: fora da lista", @(appAllowed(@"outro.app")), @NO);
    conferirIgual(@"aplicativo: que não é texto", @(appAllowed(@5)), @NO);
    conferirIgual(@"aplicativo: nulo", @(appAllowed(nil)), @NO);
    g_allowedAppIDs = [NSSet setWithObject:@"*"];
    conferirIgual(@"aplicativo: coringa aceita qualquer texto", @(appAllowed(@"qualquer.app")), @YES);
    conferirIgual(@"aplicativo: coringa não aceita o que não é texto", @(appAllowed(@5)), @NO);
    g_allowedAppIDs = [NSSet set];
    conferirIgual(@"aplicativo: lista vazia", @(appAllowed(@"teste.camera")), @NO);
    g_allowedAppIDs = antes;
}

#include "cenas_do_soquete.h"

static void cenasDoControle(void) {
    controleDoPrazo();
    controleDoEndereco();
    controleDosAplicativos();
    controleDaTaxaDeQuadros();
    controleDaPortaRemota();
    controleDasOpcoes();
    controleDoArquivo();
    controleDosEfeitos();
    aplicativoPermitido();
    cenasDoSoquete();
}
