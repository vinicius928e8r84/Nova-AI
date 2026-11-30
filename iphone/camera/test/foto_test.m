#import <Foundation/Foundation.h>
#include "Controle.m"
#include "Estado.m"
#include "Ganchos.m"

void MSHookMessageEx(Class classe, SEL seletor, IMP substituto, IMP *original) {}

static int falhas = 0;
static NSMutableArray<NSString *> *diario;

static void conferir(NSString *nome, id obtido, id esperado) {
    BOOL ok = obtido == esperado || [obtido isEqual:esperado];
    printf("%s %s\n", ok ? "ok" : "FALHOU", nome.UTF8String);
    if (!ok) {
        printf("    obtido:   %s\n    esperado: %s\n", [[obtido description] UTF8String], [[esperado description] UTF8String]);
        falhas++;
    }
}

static void conferirNumero(NSString *nome, unsigned long obtido, unsigned long esperado) {
    conferir(nome, @(obtido), @(esperado));
}

static void aguardar(BOOL (^pronto)(void), NSTimeInterval limite) {
    NSDate *fim = [NSDate dateWithTimeIntervalSinceNow:limite];
    while (!pronto() && [fim timeIntervalSinceNow] > 0) usleep(5000);
}

static void esperarSemEfeito(void) {
    usleep(400000);
}

static Class classeComIvars(const char *nome, NSArray<NSArray *> *ivars) {
    Class classe = objc_getClass(nome);
    if (classe) return classe;
    classe = objc_allocateClassPair([NSObject class], nome, 0);
    for (NSArray *ivar in ivars)
        class_addIvar(classe, [ivar[0] UTF8String], [ivar[1] unsignedLongValue], [ivar[2] unsignedCharValue], [ivar[3] UTF8String]);
    objc_registerClassPair(classe);
    return classe;
}

static Class classeSimples(const char *nome) {
    return classeComIvars(nome, @[]);
}

static void guardar(id objeto, const char *nome, id valor) {
    objc_setAssociatedObject(objeto, sel_registerName(nome), valor, OBJC_ASSOCIATION_RETAIN);
}

static void getterDeObjeto(Class classe, const char *nome) {
    SEL seletor = sel_registerName(nome);
    class_addMethod(classe, seletor, imp_implementationWithBlock(^id(id self) {
        return objc_getAssociatedObject(self, seletor);
    }), "@16@0:8");
}

static void getterInteiro(Class classe, const char *nome) {
    SEL seletor = sel_registerName(nome);
    class_addMethod(classe, seletor, imp_implementationWithBlock(^int(id self) {
        return [objc_getAssociatedObject(self, seletor) intValue];
    }), "i16@0:8");
}

static void getterLongo(Class classe, const char *nome) {
    SEL seletor = sel_registerName(nome);
    class_addMethod(classe, seletor, imp_implementationWithBlock(^long long(id self) {
        return [objc_getAssociatedObject(self, seletor) longLongValue];
    }), "q16@0:8");
}

static void getterReal(Class classe, const char *nome) {
    SEL seletor = sel_registerName(nome);
    class_addMethod(classe, seletor, imp_implementationWithBlock(^double(id self) {
        return [objc_getAssociatedObject(self, seletor) doubleValue];
    }), "d16@0:8");
}

static Class classeDaConfiguracao(void) {
    Class classe = classeSimples("ConfiguracaoDeFotoFalsa");
    if (!class_getInstanceMethod(classe, sel_registerName("settingsID"))) {
        getterLongo(classe, "settingsID");
        getterInteiro(classe, "captureFlags");
        getterReal(classe, "captureType");
        getterDeObjeto(classe, "captureStreamSettings");
    }
    return classe;
}

static Class classeDoFluxoDaConfiguracao(void) {
    Class classe = classeSimples("FluxoDaConfiguracaoFalso");
    if (!class_getInstanceMethod(classe, sel_registerName("portType"))) {
        getterDeObjeto(classe, "portType");
        getterInteiro(classe, "expectedFrameCaptureCount");
        getterInteiro(classe, "expectedTimeMachineFrameCaptureCount");
        getterLongo(classe, "timeMachineFrameCount");
    }
    return classe;
}

static id novaConfiguracao(int identificador, id fluxos) {
    id configuracao = [classeDaConfiguracao() new];
    guardar(configuracao, "settingsID", @(identificador));
    guardar(configuracao, "captureFlags", @3);
    guardar(configuracao, "captureType", @2);
    guardar(configuracao, "captureStreamSettings", fluxos);
    return configuracao;
}

static id novoFluxoDaConfiguracao(id porta, int quadros, int quadrosDaMaquina, int contagem) {
    id fluxo = [classeDoFluxoDaConfiguracao() new];
    guardar(fluxo, "portType", porta);
    guardar(fluxo, "expectedFrameCaptureCount", @(quadros));
    guardar(fluxo, "expectedTimeMachineFrameCaptureCount", @(quadrosDaMaquina));
    guardar(fluxo, "timeMachineFrameCount", @(contagem));
    return fluxo;
}

static Class classeDoDispositivoFisico(int enchimento) {
    NSString *nome = [NSString stringWithFormat:@"FisicoFalso%d", enchimento];
    NSMutableArray *ivars = [NSMutableArray array];
    for (int i = 0; i < enchimento; i++)
        [ivars addObject:@[[NSString stringWithFormat:@"_enchimento%d", i], @(sizeof(id)), @3, @"@"]];
    [ivars addObject:@[@"_captureDevice", @(sizeof(id)), @3, @"@"]];
    Class classe = classeComIvars(nome.UTF8String, ivars);
    if (!class_getInstanceMethod(classe, sel_registerName("captureStream"))) getterDeObjeto(classe, "captureStream");
    return classe;
}

static id novoFisico(int enchimento, id dispositivo, id fluxo) {
    id fisico = [classeDoDispositivoFisico(enchimento) new];
    object_setIvar(fisico, class_getInstanceVariable(object_getClass(fisico), "_captureDevice"), dispositivo);
    guardar(fisico, "captureStream", fluxo);
    guardar(fisico, "dispositivoVivo", dispositivo);
    return fisico;
}

static Class classeDoFluxo(BOOL comAvisoDeFoto) {
    const char *nome = comAvisoDeFoto ? "FluxoComAvisoFalso" : "FluxoSemAvisoFalso";
    Class classe = classeSimples(nome);
    if (comAvisoDeFoto && !class_getInstanceMethod(classe, sel_registerName("willCaptureStillImageFromFirmware")))
        class_addMethod(classe, sel_registerName("willCaptureStillImageFromFirmware"), imp_implementationWithBlock(^(id self) {
            [diario addObject:@"aviso"];
        }), "v16@0:8");
    return classe;
}

static OBSBridgeContext *novoContexto(id fisico, id grafo, BOOL rodando, BOOL mestre) {
    OBSBridgeContext *contexto = [OBSBridgeContext new];
    contexto.physical = fisico;
    contexto.graph = grafo;
    contexto.running = rodando;
    contexto.masterSource = mestre;
    g_contexts[[NSValue valueWithPointer:(__bridge const void *)fisico]] = contexto;
    return contexto;
}

static CMSampleBufferRef novaAmostra(size_t largura, size_t altura) {
    CVPixelBufferRef pixels = NULL;
    CVPixelBufferCreate(kCFAllocatorDefault, largura, altura, kCVPixelFormatType_32BGRA, NULL, &pixels);
    CMVideoFormatDescriptionRef formato = NULL;
    CMVideoFormatDescriptionCreateForImageBuffer(kCFAllocatorDefault, pixels, &formato);
    CMSampleTimingInfo tempo = {kCMTimeInvalid, kCMTimeZero, kCMTimeInvalid};
    CMSampleBufferRef amostra = NULL;
    CMSampleBufferCreateReadyWithImageBuffer(kCFAllocatorDefault, pixels, formato, &tempo, &amostra);
    CFRelease(formato);
    CVPixelBufferRelease(pixels);
    return amostra;
}

static CMSampleBufferRef amostraSemImagem(void) {
    CMSampleBufferRef amostra = NULL;
    CMSampleBufferCreate(kCFAllocatorDefault, NULL, true, NULL, NULL, NULL, 0, 0, NULL, 0, NULL, &amostra);
    return amostra;
}

static void marcarComConfiguracao(CMSampleBufferRef amostra, int identificador) {
    id configuracao = novaConfiguracao(identificador, nil);
    CMSetAttachment(amostra, CFSTR("BWStillImageCaptureSettings"), (__bridge CFTypeRef)configuracao, kCMAttachmentMode_ShouldPropagate);
}

static void definirMetadados(CMSampleBufferRef amostra, id metadados) {
    CMSetAttachment(amostra, CFSTR("MetadataDictionary"), (__bridge CFTypeRef)metadados, kCMAttachmentMode_ShouldPropagate);
}

static NSString *portaDaAmostra(CMSampleBufferRef amostra) {
    id metadados = (__bridge id)CMGetAttachment(amostra, CFSTR("MetadataDictionary"), NULL);
    return [metadados isKindOfClass:[NSDictionary class]] ? metadados[@"PortType"] : @"sem dicionário";
}

static void originalDoDispositivo(id dispositivo, SEL seletor, id conclusao) {
    [diario addObject:@"original:preparar"];
}

static void originalDoFluxo(id fluxo, SEL seletor, id configuracao) {
    [diario addObject:@"original:fluxo"];
}

static void originalDoRenderDaMaquina(id no, SEL seletor, CMSampleBufferRef amostra, id entrada) {
    [diario addObject:[NSString stringWithFormat:@"original:render:%@", amostra ? portaDaAmostra(amostra) : @"sem amostra"]];
}

static void originalDoManejoDaMaquina(id no, SEL seletor, CMSampleBufferRef amostra) {
    [diario addObject:@"original:manejo"];
}

static BOOL respostaDoCompleto;

static BOOL originalDoCompletoDaMaquina(id no, SEL seletor) {
    [diario addObject:@"original:completo"];
    return respostaDoCompleto;
}

static void originalDaEmissao(id saida, SEL seletor, CMSampleBufferRef amostra) {
    [diario addObject:@"original:emitir"];
}

static void originalDoRenderDoCoordenador(id no, SEL seletor, CMSampleBufferRef amostra, id entrada) {
    [diario addObject:@"original:coordenador"];
}

static void originalDoRenderDoGNR(id no, SEL seletor, CMSampleBufferRef amostra, id entrada) {
    [diario addObject:@"original:gnr"];
}

static void zerar(void) {
    g_lock = [NSRecursiveLock new];
    g_contexts = [NSMutableDictionary new];
    g_photoRoute = [NSMutableArray new];
    if (!g_controlQueue) g_controlQueue = dispatch_queue_create("teste.foto.controle", DISPATCH_QUEUE_SERIAL);
    diario = [NSMutableArray new];
    g_enabled = YES;
    g_faulted = NO;
    g_continuous = YES;
    g_expires = 0;
    g_photoPrepareBypass = NO;
    g_physicalClass = Nil;
    g_photoPrepareBypasses = g_photoStillRequests = g_photoPortRemaps = g_photoTimeMachineHandles = 0;
    g_photoTimeMachineOutputEmits = g_photoTimeMachineCompleteChecks = g_photoTimeMachineCompleteTrue = 0;
    g_photoTimeMachineConnectionsResumed = g_photoCoordinatorRenders = g_photoSyntheticWillCaptures = 0;
    g_photoCoordinatorOutputEmits = g_photoGNRBypasses = 0;
    g_lastPhotoStreamSettings = g_lastTimeMachineFrame = g_lastCoordinatorState = g_lastGNRFrame = nil;
    g_originalDevicePrepare = originalDoDispositivo;
    g_originalStreamPrepareStill = originalDoFluxo;
    g_originalTimeMachineRender = originalDoRenderDaMaquina;
    g_originalTimeMachineHandle = originalDoManejoDaMaquina;
    g_originalTimeMachineComplete = originalDoCompletoDaMaquina;
    g_originalOutputEmit = originalDaEmissao;
    g_originalCoordinatorRender = originalDoRenderDoCoordenador;
    g_originalGNRRender = originalDoRenderDoGNR;
}

static void cenasDoDispositivo(void) {
    id dispositivo = [NSObject new];
    __block NSMutableArray *respostas;
    void (^completar)(int32_t) = ^(int32_t valor) { [respostas addObject:@(valor)]; };

    zerar(); respostas = [NSMutableArray array];
    g_photoPrepareBypass = NO;
    g_physicalClass = classeDoDispositivoFisico(11);
    novoContexto(novoFisico(11, dispositivo, nil), nil, YES, YES);
    bridgeDevicePrepare(dispositivo, NULL, completar);
    conferir(@"dispositivo: sem a opção de foto, chama o original", diario, (@[@"original:preparar"]));
    conferirNumero(@"dispositivo: sem a opção de foto, não conta desvio", g_photoPrepareBypasses, 0);

    zerar(); respostas = [NSMutableArray array];
    g_photoPrepareBypass = YES;
    g_physicalClass = classeDoDispositivoFisico(11);
    novoContexto(novoFisico(11, dispositivo, nil), nil, YES, YES);
    NSDate *inicio = [NSDate date];
    __block NSTimeInterval duracao = 0;
    void (^medir)(int32_t) = ^(int32_t valor) { duracao = -[inicio timeIntervalSinceNow]; [respostas addObject:@(valor)]; };
    bridgeDevicePrepare(dispositivo, NULL, medir);
    conferir(@"dispositivo: contexto rodando é desviado sem chamar o original", diario, (@[]));
    conferirNumero(@"dispositivo: conta o desvio", g_photoPrepareBypasses, 1);
    aguardar(^BOOL{ return respostas.count > 0; }, 2);
    conferir(@"dispositivo: a conclusão volta com 0", respostas, (@[@0]));
    conferir(@"dispositivo: a conclusão espera cerca de 100 ms", @(duracao >= 0.09 && duracao < 1.0), @YES);

    zerar(); respostas = [NSMutableArray array];
    g_photoPrepareBypass = YES;
    g_physicalClass = classeDoDispositivoFisico(11);
    novoContexto(novoFisico(11, dispositivo, nil), nil, NO, YES);
    bridgeDevicePrepare(dispositivo, NULL, completar);
    conferir(@"dispositivo: contexto parado chama o original", diario, (@[@"original:preparar"]));

    zerar(); respostas = [NSMutableArray array];
    g_photoPrepareBypass = YES;
    g_physicalClass = classeDoDispositivoFisico(11);
    novoContexto(novoFisico(11, [NSObject new], nil), nil, YES, YES);
    bridgeDevicePrepare(dispositivo, NULL, completar);
    conferir(@"dispositivo: outro dispositivo chama o original", diario, (@[@"original:preparar"]));

    zerar(); respostas = [NSMutableArray array];
    g_photoPrepareBypass = YES;
    g_physicalClass = classeDoDispositivoFisico(11);
    novoContexto(novoFisico(11, dispositivo, nil), nil, YES, YES);
    bridgeDevicePrepare(dispositivo, NULL, nil);
    conferir(@"dispositivo: sem conclusão chama o original", diario, (@[@"original:preparar"]));

    zerar(); respostas = [NSMutableArray array];
    g_photoPrepareBypass = YES;
    g_enabled = NO;
    g_physicalClass = classeDoDispositivoFisico(11);
    novoContexto(novoFisico(11, dispositivo, nil), nil, YES, YES);
    bridgeDevicePrepare(dispositivo, NULL, completar);
    conferir(@"dispositivo: sem concessão chama o original", diario, (@[@"original:preparar"]));

    zerar(); respostas = [NSMutableArray array];
    g_photoPrepareBypass = YES;
    g_physicalClass = classeDoDispositivoFisico(10);
    novoContexto(novoFisico(10, dispositivo, nil), nil, YES, YES);
    bridgeDevicePrepare(dispositivo, NULL, completar);
    conferir(@"dispositivo: campo fora do deslocamento 96 chama o original", diario, (@[@"original:preparar"]));

    zerar(); respostas = [NSMutableArray array];
    g_photoPrepareBypass = YES;
    novoContexto(novoFisico(11, dispositivo, nil), nil, YES, YES);
    bridgeDevicePrepare(dispositivo, NULL, completar);
    conferir(@"dispositivo: sem a classe física chama o original", diario, (@[@"original:preparar"]));
    esperarSemEfeito();
    conferir(@"dispositivo: nenhuma conclusão chega sozinha", respostas, (@[]));
}

static NSDictionary *fluxoEsperado(id porta, int quadros, int quadrosDaMaquina, int contagem) {
    return @{@"portType": porta, @"expectedFrameCaptureCount": @(quadros),
             @"expectedTimeMachineFrameCaptureCount": @(quadrosDaMaquina), @"timeMachineFrameCount": @(contagem)};
}

static void cenasDoFluxo(void) {
    Class classeDoFluxoComAviso = classeDoFluxo(YES);
    id fluxo = [classeDoFluxoComAviso new];
    id grafo = [NSObject new];
    NSArray *fluxosDaConfiguracao = @[
        novoFluxoDaConfiguracao(@"PortTypeBack", 1, 2, 3),
        novoFluxoDaConfiguracao(nil, 4, 5, 6),
        novoFluxoDaConfiguracao(@"PortTypeFront", 7, 8, 9),
        novoFluxoDaConfiguracao(@"PortTypeTele", 10, 11, 12),
        novoFluxoDaConfiguracao(@"PortTypeExtra", 13, 14, 15)];
    id configuracao = novaConfiguracao(7, fluxosDaConfiguracao);
    NSDictionary *registroEsperado = @{
        @"settingsID": @7, @"captureFlags": @3, @"captureType": [NSNull null],
        @"streams": @[fluxoEsperado(@"PortTypeBack", 1, 2, 3), fluxoEsperado(@"<nil>", 4, 5, 6),
                      fluxoEsperado(@"PortTypeFront", 7, 8, 9), fluxoEsperado(@"PortTypeTele", 10, 11, 12)]};

    zerar();
    OBSBridgeContext *contexto = novoContexto(novoFisico(11, nil, fluxo), grafo, YES, YES);
    bridgeStreamPrepareStill(fluxo, NULL, configuracao);
    conferir(@"fluxo: sem a opção de foto só chama o original", diario, (@[@"original:fluxo"]));
    conferir(@"fluxo: sem a opção de foto não grava as configurações", g_lastPhotoStreamSettings, nil);
    conferir(@"fluxo: sem a opção de foto não guarda o pedido", contexto.pendingPhotoSettings, nil);

    zerar();
    g_photoPrepareBypass = YES;
    contexto = novoContexto(novoFisico(11, nil, fluxo), grafo, YES, YES);
    bridgeStreamPrepareStill(fluxo, NULL, configuracao);
    conferir(@"fluxo: chama o original antes do aviso de foto", diario, (@[@"original:fluxo", @"aviso"]));
    conferir(@"fluxo: grava as configurações com no máximo 4 fluxos", g_lastPhotoStreamSettings, registroEsperado);
    conferir(@"fluxo: guarda a configuração pedida no contexto", @(contexto.pendingPhotoSettings == configuracao), @YES);
    conferir(@"fluxo: guarda o fluxo pedido no contexto", @(contexto.pendingPhotoStream == fluxo), @YES);
    conferirNumero(@"fluxo: conta um pedido de foto", g_photoStillRequests, 1);
    conferirNumero(@"fluxo: conta o aviso sintético", g_photoSyntheticWillCaptures, 1);

    zerar();
    g_photoPrepareBypass = YES;
    OBSBridgeContext *escravo = novoContexto(novoFisico(11, nil, [NSObject new]), grafo, YES, NO);
    contexto = novoContexto(novoFisico(11, nil, fluxo), grafo, YES, NO);
    OBSBridgeContext *mestre = novoContexto(novoFisico(11, nil, [NSObject new]), grafo, YES, YES);
    bridgeStreamPrepareStill(fluxo, NULL, configuracao);
    conferir(@"fluxo: o pedido vai para o contexto mestre do mesmo grafo", @(mestre.pendingPhotoSettings == configuracao && mestre.pendingPhotoStream == fluxo), @YES);
    conferir(@"fluxo: os outros contextos não recebem o pedido", @(escravo.pendingPhotoSettings == nil && contexto.pendingPhotoSettings == nil), @YES);
    conferir(@"fluxo: avisa uma vez", diario, (@[@"original:fluxo", @"aviso"]));

    zerar();
    g_photoPrepareBypass = YES;
    mestre = novoContexto(novoFisico(11, nil, [NSObject new]), [NSObject new], YES, YES);
    novoContexto(novoFisico(11, nil, fluxo), grafo, YES, NO);
    bridgeStreamPrepareStill(fluxo, NULL, configuracao);
    conferir(@"fluxo: mestre de outro grafo não recebe o pedido", @(mestre.pendingPhotoSettings == nil), @YES);
    conferirNumero(@"fluxo: sem mestre no grafo não conta pedido", g_photoStillRequests, 0);
    conferir(@"fluxo: sem mestre no grafo ainda grava as configurações", g_lastPhotoStreamSettings, registroEsperado);
    conferir(@"fluxo: sem mestre no grafo não avisa", diario, (@[@"original:fluxo"]));

    zerar();
    g_photoPrepareBypass = YES;
    novoContexto(novoFisico(11, nil, fluxo), grafo, NO, YES);
    bridgeStreamPrepareStill(fluxo, NULL, configuracao);
    conferirNumero(@"fluxo: contexto parado não conta pedido", g_photoStillRequests, 0);

    zerar();
    g_photoPrepareBypass = YES;
    novoContexto(novoFisico(11, nil, fluxo), grafo, YES, YES);
    bridgeStreamPrepareStill(fluxo, NULL, nil);
    conferir(@"fluxo: sem configuração só chama o original", diario, (@[@"original:fluxo"]));
    conferir(@"fluxo: sem configuração não grava", g_lastPhotoStreamSettings, nil);

    zerar();
    g_photoPrepareBypass = YES;
    g_enabled = NO;
    novoContexto(novoFisico(11, nil, fluxo), grafo, YES, YES);
    bridgeStreamPrepareStill(fluxo, NULL, configuracao);
    conferir(@"fluxo: sem concessão só chama o original", diario, (@[@"original:fluxo"]));
    conferir(@"fluxo: sem concessão não grava", g_lastPhotoStreamSettings, nil);

    zerar();
    g_photoPrepareBypass = YES;
    id fluxoSemAviso = [classeDoFluxo(NO) new];
    contexto = novoContexto(novoFisico(11, nil, fluxoSemAviso), grafo, YES, YES);
    bridgeStreamPrepareStill(fluxoSemAviso, NULL, configuracao);
    conferir(@"fluxo: sem o método de aviso o pedido ainda é guardado", @(contexto.pendingPhotoStream == fluxoSemAviso), @YES);
    conferirNumero(@"fluxo: sem o método de aviso conta o pedido", g_photoStillRequests, 1);
    conferirNumero(@"fluxo: sem o método de aviso não conta aviso", g_photoSyntheticWillCaptures, 0);
    conferir(@"fluxo: sem o método de aviso só chama o original", diario, (@[@"original:fluxo"]));

    zerar();
    g_photoPrepareBypass = YES;
    novoContexto(novoFisico(11, nil, fluxo), grafo, YES, YES);
    bridgeStreamPrepareStill(fluxo, NULL, novaConfiguracao(8, @"não é lista"));
    conferir(@"fluxo: lista de fluxos que não é lista vira vazia", g_lastPhotoStreamSettings,
        (@{@"settingsID": @8, @"captureFlags": @3, @"captureType": [NSNull null], @"streams": @[]}));
}

static CMSampleBufferRef amostraDaMaquina(NSString *porta, int identificador) {
    CMSampleBufferRef amostra = novaAmostra(4, 6);
    marcarComConfiguracao(amostra, identificador);
    definirMetadados(amostra, @{@"PortType": porta, @"Outro": @"valor"});
    return amostra;
}

static Class classeDaMaquina(void) {
    Class classe = classeSimples("BWStillImageTimeMachineFrameCoordinatorNode");
    if (!class_getInstanceMethod(classe, sel_registerName("outputForPortType:")))
        class_addMethod(classe, sel_registerName("outputForPortType:"), imp_implementationWithBlock(^id(id self, NSString *porta) {
            return objc_getAssociatedObject(self, sel_registerName(porta.UTF8String));
        }), "@24@0:8@16");
    return classe;
}

static id novoNoDaMaquina(BOOL comSaidaTraseira, BOOL comSaidaDaPonte) {
    id no = [classeDaMaquina() new];
    if (comSaidaTraseira) guardar(no, "PortTypeBack", [NSObject new]);
    if (comSaidaDaPonte) guardar(no, "OBSBridgeStill", [NSObject new]);
    return no;
}

static void cenasDoRenderDaMaquina(void) {
    id no = novoNoDaMaquina(YES, YES);

    zerar();
    CMSampleBufferRef amostra = amostraDaMaquina(@"OBSBridgeStill", 21);
    bridgeTimeMachineRender(no, NULL, amostra, nil);
    conferir(@"máquina de tempo: porta do pedido é trocada pela traseira antes do original", diario, (@[@"original:render:PortTypeBack"]));
    conferir(@"máquina de tempo: guarda o resto dos metadados", ((__bridge NSDictionary *)CMGetAttachment(amostra, CFSTR("MetadataDictionary"), NULL))[@"Outro"], @"valor");
    conferirNumero(@"máquina de tempo: conta a troca de porta", g_photoPortRemaps, 1);
    conferir(@"máquina de tempo: grava o último quadro", g_lastTimeMachineFrame,
        (@{@"backOutput": @YES, @"bridgeOutput": @YES, @"hasImage": @YES, @"settingsID": @21}));
    CFRelease(amostra);

    zerar();
    amostra = amostraDaMaquina(@"OBSBridgeStill", 22);
    bridgeTimeMachineRender(novoNoDaMaquina(NO, NO), NULL, amostra, nil);
    conferir(@"máquina de tempo: sem as saídas grava falso nas duas", g_lastTimeMachineFrame,
        (@{@"backOutput": @NO, @"bridgeOutput": @NO, @"hasImage": @YES, @"settingsID": @22}));
    CFRelease(amostra);

    zerar();
    amostra = amostraDaMaquina(@"PortTypeFront", 23);
    bridgeTimeMachineRender(no, NULL, amostra, nil);
    conferir(@"máquina de tempo: outra porta passa direto", diario, (@[@"original:render:PortTypeFront"]));
    conferirNumero(@"máquina de tempo: outra porta não conta troca", g_photoPortRemaps, 0);
    conferir(@"máquina de tempo: outra porta não grava quadro", g_lastTimeMachineFrame, nil);
    CFRelease(amostra);

    zerar();
    g_enabled = NO;
    amostra = amostraDaMaquina(@"OBSBridgeStill", 24);
    bridgeTimeMachineRender(no, NULL, amostra, nil);
    conferir(@"máquina de tempo: sem concessão a porta continua a do pedido", diario, (@[@"original:render:OBSBridgeStill"]));
    conferirNumero(@"máquina de tempo: sem concessão não conta troca", g_photoPortRemaps, 0);
    CFRelease(amostra);

    zerar();
    amostra = novaAmostra(4, 6);
    definirMetadados(amostra, @{@"PortType": @"OBSBridgeStill"});
    bridgeTimeMachineRender(no, NULL, amostra, nil);
    conferir(@"máquina de tempo: sem configuração de foto passa direto", diario, (@[@"original:render:OBSBridgeStill"]));
    CFRelease(amostra);

    zerar();
    amostra = novaAmostra(4, 6);
    marcarComConfiguracao(amostra, 25);
    definirMetadados(amostra, @"não é dicionário");
    bridgeTimeMachineRender(no, NULL, amostra, nil);
    conferirNumero(@"máquina de tempo: metadados que não são dicionário não contam troca", g_photoPortRemaps, 0);
    CFRelease(amostra);

    zerar();
    amostra = amostraSemImagem();
    marcarComConfiguracao(amostra, 26);
    definirMetadados(amostra, @{@"PortType": @"OBSBridgeStill"});
    bridgeTimeMachineRender(no, NULL, amostra, nil);
    conferir(@"máquina de tempo: amostra sem imagem grava hasImage falso", g_lastTimeMachineFrame,
        (@{@"backOutput": @YES, @"bridgeOutput": @YES, @"hasImage": @NO, @"settingsID": @26}));
    CFRelease(amostra);

    zerar();
    bridgeTimeMachineRender(no, NULL, NULL, nil);
    conferir(@"máquina de tempo: amostra nula passa direto", diario, (@[@"original:render:sem amostra"]));
}

static void cenasDoManejoEDoCompleto(void) {
    zerar();
    CMSampleBufferRef marcada = novaAmostra(4, 6);
    marcarComConfiguracao(marcada, 31);
    CMSampleBufferRef solta = novaAmostra(4, 6);
    bridgeTimeMachineHandle(nil, NULL, marcada);
    bridgeTimeMachineHandle(nil, NULL, solta);
    bridgeTimeMachineHandle(nil, NULL, NULL);
    conferirNumero(@"manejo: só amostra com configuração de foto é contada", g_photoTimeMachineHandles, 1);
    conferir(@"manejo: sempre chama o original", diario, (@[@"original:manejo", @"original:manejo", @"original:manejo"]));
    CFRelease(marcada);
    CFRelease(solta);

    zerar();
    respostaDoCompleto = YES;
    conferir(@"completo: devolve a resposta do original", @(bridgeTimeMachineComplete(nil, NULL)), @YES);
    respostaDoCompleto = NO;
    conferir(@"completo: devolve também a resposta falsa", @(bridgeTimeMachineComplete(nil, NULL)), @NO);
    conferirNumero(@"completo: conta as verificações", g_photoTimeMachineCompleteChecks, 2);
    conferirNumero(@"completo: conta só as respostas verdadeiras", g_photoTimeMachineCompleteTrue, 1);
}

static Class classeDaConexao(BOOL comRetomada) {
    NSArray *ivars = @[@[@"_a", @8, @3, @"@"], @[@"_b", @8, @3, @"@"], @[@"_c", @8, @3, @"@"], @[@"_d", @8, @3, @"@"],
                       @[@"_suspensa", @1, @0, @"c"], @[@"_p1", @1, @0, @"c"], @[@"_p2", @1, @0, @"c"], @[@"_p3", @1, @0, @"c"],
                       @[@"_soEventos", @1, @0, @"c"]];
    Class classe = classeComIvars(comRetomada ? "ConexaoComRetomadaFalsa" : "ConexaoSemRetomadaFalsa", ivars);
    if (!class_getInstanceMethod(classe, sel_registerName("input"))) getterDeObjeto(classe, "input");
    if (comRetomada && !class_getInstanceMethod(classe, sel_registerName("resumeForEventsOnly:")))
        class_addMethod(classe, sel_registerName("resumeForEventsOnly:"), imp_implementationWithBlock(^(id self, BOOL soEventos) {
            [diario addObject:[NSString stringWithFormat:@"retomou:%d", soEventos]];
        }), "v20@0:8B16");
    return classe;
}

static id novaConexao(BOOL comRetomada, BOOL suspensa, BOOL soEventos, id noDeDestino) {
    Class classe = classeDaConexao(comRetomada);
    id conexao = [classe new];
    ptrdiff_t suspensaEm = ivar_getOffset(class_getInstanceVariable(classe, "_suspensa"));
    ptrdiff_t soEventosEm = ivar_getOffset(class_getInstanceVariable(classe, "_soEventos"));
    if (suspensaEm != 0x28 || soEventosEm != 0x2c) {
        printf("FALHOU deslocamentos da conexão falsa: %td %td\n", suspensaEm, soEventosEm);
        exit(2);
    }
    uint8_t *bytes = (uint8_t *)(__bridge void *)conexao;
    bytes[0x28] = suspensa;
    bytes[0x2c] = soEventos;
    Class classeDaEntrada = classeSimples("EntradaFalsa");
    if (!class_getInstanceMethod(classeDaEntrada, sel_registerName("node"))) getterDeObjeto(classeDaEntrada, "node");
    id entrada = [classeDaEntrada new];
    guardar(entrada, "node", noDeDestino);
    guardar(conexao, "input", entrada);
    return conexao;
}

static id novaSaida(id dono, id conexao) {
    Class classe = classeSimples("SaidaFalsa");
    if (!class_getInstanceMethod(classe, sel_registerName("node"))) {
        getterDeObjeto(classe, "node");
        getterDeObjeto(classe, "connection");
        getterDeObjeto(classe, "liveFormat");
        class_addMethod(classe, sel_registerName("emitSampleBuffer:"), imp_implementationWithBlock(^(id self, CMSampleBufferRef amostra) {
            NSValue *esperada = objc_getAssociatedObject(self, sel_registerName("esperada"));
            [diario addObject:esperada.pointerValue == (void *)amostra ? @"emitiu:igual" : @"emitiu:outra"];
        }), "v24@0:8^{opaqueCMSampleBuffer=}16");
    }
    id saida = [classe new];
    guardar(saida, "node", dono);
    guardar(saida, "connection", conexao);
    return saida;
}

static Class classeDoCoordenador(void) {
    NSArray *ivars = @[@[@"_active", @1, @0, @"B"], @[@"_clientExpectedImagesOrErrorsForRequest", @4, @2, @"i"],
                       @[@"_clientReceivedImagesOrErrorsForRequest", @4, @2, @"i"],
                       @[@"_currentResolvedStillImageCaptureSettings", @8, @3, @"@"],
                       @[@"_receivedImagesOrErrorsForRequestByPortType", @8, @3, @"@"]];
    return classeComIvars("BWStillImageCoordinatorNode", ivars);
}

static id donoDoCoordenador(void) {
    return [classeDoCoordenador() new];
}

static id donoDaMaquina(void) {
    return [classeDaMaquina() new];
}

static void cenasDaEmissao(void) {
    NSString *nomeDaMaquina = @"BWStillImageTimeMachineFrameCoordinatorNode";
    NSString *nomeDoCoordenador = @"BWStillImageCoordinatorNode";
    id destino = [classeSimples("DestinoFalso") new];

    zerar();
    g_photoStillRequests = 1;
    CMSampleBufferRef marcada = novaAmostra(4, 6);
    marcarComConfiguracao(marcada, 41);
    id conexao = novaConexao(YES, NO, NO, destino);
    bridgeOutputEmit(novaSaida(donoDoCoordenador(), conexao), NULL, marcada);
    conferir(@"emissão: registra a rota da foto pedida", g_photoRoute, (@[@{
        @"source": nomeDoCoordenador, @"destination": @"DestinoFalso", @"width": @4, @"hasSettings": @YES,
        @"hasConnection": @YES, @"suspended": @NO, @"eventsOnly": @NO}]));
    conferirNumero(@"emissão: conta a emissão do coordenador", g_photoCoordinatorOutputEmits, 1);
    conferirNumero(@"emissão: coordenador não conta emissão da máquina", g_photoTimeMachineOutputEmits, 0);
    conferir(@"emissão: chama o original por último", diario, (@[@"original:emitir"]));

    zerar();
    g_photoStillRequests = 1;
    CMSampleBufferRef larga = novaAmostra(3000, 2);
    conexao = novaConexao(YES, YES, YES, nil);
    bridgeOutputEmit(novaSaida(donoDoCoordenador(), conexao), NULL, larga);
    conferir(@"emissão: imagem larga sem configuração entra na rota", g_photoRoute, (@[@{
        @"source": nomeDoCoordenador, @"destination": @"<nil>", @"width": @3000, @"hasSettings": @NO,
        @"hasConnection": @YES, @"suspended": @YES, @"eventsOnly": @YES}]));
    CFRelease(larga);

    zerar();
    g_photoStillRequests = 1;
    CMSampleBufferRef estreita = novaAmostra(2999, 2);
    bridgeOutputEmit(novaSaida(donoDoCoordenador(), nil), NULL, estreita);
    conferir(@"emissão: imagem de 2999 sem configuração fica fora da rota", g_photoRoute, (@[]));
    conferirNumero(@"emissão: coordenador sem conexão ainda conta a emissão", g_photoCoordinatorOutputEmits, 1);
    CFRelease(estreita);

    zerar();
    g_photoStillRequests = 1;
    bridgeOutputEmit(novaSaida(donoDoCoordenador(), nil), NULL, marcada);
    conferir(@"emissão: sem conexão a rota guarda falso e <nil>", g_photoRoute, (@[@{
        @"source": nomeDoCoordenador, @"destination": @"<nil>", @"width": @4, @"hasSettings": @YES,
        @"hasConnection": @NO, @"suspended": @NO, @"eventsOnly": @NO}]));

    zerar();
    bridgeOutputEmit(novaSaida(donoDoCoordenador(), conexao), NULL, marcada);
    conferir(@"emissão: sem pedido de foto a rota fica vazia", g_photoRoute, (@[]));

    zerar();
    g_photoStillRequests = 1;
    g_enabled = NO;
    bridgeOutputEmit(novaSaida(donoDoCoordenador(), conexao), NULL, marcada);
    conferir(@"emissão: sem concessão a rota fica vazia", g_photoRoute, (@[]));

    zerar();
    g_photoStillRequests = 1;
    for (int i = 0; i < 64; i++) [g_photoRoute addObject:@(i)];
    bridgeOutputEmit(novaSaida(donoDoCoordenador(), conexao), NULL, marcada);
    conferirNumero(@"emissão: a rota para em 64 entradas", g_photoRoute.count, 64);
    conferir(@"emissão: a rota cheia não troca a última entrada", g_photoRoute.lastObject, @63);

    zerar();
    g_photoStillRequests = 1;
    bridgeOutputEmit(novaSaida(nil, conexao), NULL, marcada);
    conferir(@"emissão: sem dono não há rota nem contagem", @(g_photoRoute.count + g_photoCoordinatorOutputEmits + g_photoTimeMachineOutputEmits), @0);
    conferir(@"emissão: sem dono ainda chama o original", diario, (@[@"original:emitir"]));

    zerar();
    g_photoStillRequests = 1;
    conexao = novaConexao(YES, YES, NO, destino);
    bridgeOutputEmit(novaSaida(donoDaMaquina(), conexao), NULL, marcada);
    conferirNumero(@"emissão: máquina de tempo conta a emissão", g_photoTimeMachineOutputEmits, 1);
    conferir(@"emissão: máquina de tempo grava o quadro antes de retomar", g_lastTimeMachineFrame, (@{
        @"backOutput": @YES, @"destination": @"DestinoFalso", @"hasConnection": @YES, @"suspendedBeforeEmit": @YES,
        @"eventsOnlyBeforeEmit": @NO, @"hasImage": @YES, @"settingsID": @41}));
    conferir(@"emissão: conexão suspensa é retomada com NO antes do original", diario, (@[@"retomou:0", @"original:emitir"]));
    conferirNumero(@"emissão: conta a retomada", g_photoTimeMachineConnectionsResumed, 1);
    conferir(@"emissão: a máquina de tempo também entra na rota", g_photoRoute, (@[@{
        @"source": nomeDaMaquina, @"destination": @"DestinoFalso", @"width": @4, @"hasSettings": @YES,
        @"hasConnection": @YES, @"suspended": @YES, @"eventsOnly": @NO}]));

    zerar();
    conexao = novaConexao(YES, NO, YES, nil);
    bridgeOutputEmit(novaSaida(donoDaMaquina(), conexao), NULL, marcada);
    conferir(@"emissão: conexão só de eventos é retomada", diario, (@[@"retomou:0", @"original:emitir"]));
    conferir(@"emissão: sem destino grava <nil>", ((NSDictionary *)g_lastTimeMachineFrame)[@"destination"], @"<nil>");

    zerar();
    conexao = novaConexao(YES, NO, NO, destino);
    bridgeOutputEmit(novaSaida(donoDaMaquina(), conexao), NULL, marcada);
    conferir(@"emissão: conexão livre não é retomada", diario, (@[@"original:emitir"]));
    conferirNumero(@"emissão: conexão livre conta a emissão", g_photoTimeMachineOutputEmits, 1);

    zerar();
    g_enabled = NO;
    conexao = novaConexao(YES, YES, YES, destino);
    bridgeOutputEmit(novaSaida(donoDaMaquina(), conexao), NULL, marcada);
    conferir(@"emissão: sem concessão a conexão não é retomada", diario, (@[@"original:emitir"]));
    conferirNumero(@"emissão: sem concessão ainda grava o quadro", g_lastTimeMachineFrame.count, 7);

    zerar();
    conexao = novaConexao(NO, YES, YES, destino);
    bridgeOutputEmit(novaSaida(donoDaMaquina(), conexao), NULL, marcada);
    conferir(@"emissão: conexão sem o método de retomada não é retomada", diario, (@[@"original:emitir"]));

    zerar();
    bridgeOutputEmit(novaSaida(donoDaMaquina(), nil), NULL, marcada);
    conferir(@"emissão: máquina de tempo sem conexão grava falso", ((NSDictionary *)g_lastTimeMachineFrame)[@"hasConnection"], @NO);
    conferir(@"emissão: máquina de tempo sem conexão não retoma", diario, (@[@"original:emitir"]));

    zerar();
    CMSampleBufferRef solta = novaAmostra(4, 6);
    bridgeOutputEmit(novaSaida(donoDaMaquina(), conexao), NULL, solta);
    conferirNumero(@"emissão: máquina de tempo sem configuração não conta", g_photoTimeMachineOutputEmits, 0);
    CFRelease(solta);

    zerar();
    bridgeOutputEmit(novaSaida(donoDaMaquina(), conexao), NULL, NULL);
    conferir(@"emissão: amostra nula só chama o original", diario, (@[@"original:emitir"]));
    CFRelease(marcada);
}

static id novoNoDoCoordenador(id resolvida, id recebidas, BOOL ativo, int esperadas, int recebidasNoCliente) {
    Class classe = classeDoCoordenador();
    id no = [classe new];
    uint8_t *bytes = (uint8_t *)(__bridge void *)no;
    bytes[ivar_getOffset(class_getInstanceVariable(classe, "_active"))] = ativo;
    int32_t valor = esperadas;
    memcpy(bytes + ivar_getOffset(class_getInstanceVariable(classe, "_clientExpectedImagesOrErrorsForRequest")), &valor, sizeof(valor));
    valor = recebidasNoCliente;
    memcpy(bytes + ivar_getOffset(class_getInstanceVariable(classe, "_clientReceivedImagesOrErrorsForRequest")), &valor, sizeof(valor));
    object_setIvar(no, class_getInstanceVariable(classe, "_currentResolvedStillImageCaptureSettings"), resolvida);
    object_setIvar(no, class_getInstanceVariable(classe, "_receivedImagesOrErrorsForRequestByPortType"), recebidas);
    guardar(no, "resolvidaViva", resolvida);
    guardar(no, "recebidasVivas", recebidas);
    return no;
}

static void cenasDoCoordenador(void) {
    zerar();
    g_photoCoordinatorOutputEmits = 5;
    CMSampleBufferRef marcada = novaAmostra(4, 6);
    marcarComConfiguracao(marcada, 51);
    id no = novoNoDoCoordenador(novaConfiguracao(52, nil), @"traseira=1", YES, 3, 2);
    bridgeCoordinatorRender(no, NULL, marcada, nil);
    conferirNumero(@"coordenador: conta o render com configuração de foto", g_photoCoordinatorRenders, 1);
    conferir(@"coordenador: chama o original", diario, (@[@"original:coordenador"]));
    conferir(@"coordenador: ainda não tem o retrato do estado", g_lastCoordinatorState, nil);
    aguardar(^BOOL{ return g_lastCoordinatorState != nil; }, 3);
    conferir(@"coordenador: grava o retrato do estado depois de 250 ms", g_lastCoordinatorState, (@{
        @"active": @YES, @"clientExpected": @3, @"clientReceived": @2, @"resolvedSettingsID": @52,
        @"receivedByPort": @"traseira=1", @"coordinatorOutputEmits": @5}));

    zerar();
    no = novoNoDoCoordenador(nil, nil, NO, 0, 0);
    bridgeCoordinatorRender(no, NULL, marcada, nil);
    aguardar(^BOOL{ return g_lastCoordinatorState != nil; }, 3);
    conferir(@"coordenador: sem objetos grava <nil> e nulos", g_lastCoordinatorState, (@{
        @"active": @NO, @"clientExpected": @0, @"clientReceived": @0, @"resolvedSettingsID": [NSNull null],
        @"receivedByPort": @"<nil>", @"coordinatorOutputEmits": @0}));

    zerar();
    CMSampleBufferRef solta = novaAmostra(4, 6);
    bridgeCoordinatorRender(no, NULL, solta, nil);
    esperarSemEfeito();
    conferirNumero(@"coordenador: amostra sem configuração não conta", g_photoCoordinatorRenders, 0);
    conferir(@"coordenador: amostra sem configuração não grava retrato", g_lastCoordinatorState, nil);
    conferir(@"coordenador: amostra sem configuração chama o original", diario, (@[@"original:coordenador"]));
    CFRelease(solta);
    CFRelease(marcada);

    zerar();
    bridgeCoordinatorRender(no, NULL, NULL, nil);
    conferir(@"coordenador: amostra nula só chama o original", diario, (@[@"original:coordenador"]));
}

static id novoNoDoGNR(id saidas) {
    Class classe = classeSimples("NoGNRFalso");
    if (!class_getInstanceMethod(classe, sel_registerName("outputs"))) getterDeObjeto(classe, "outputs");
    id no = [classe new];
    guardar(no, "outputs", saidas);
    return no;
}

static id novaSaidaDoGNR(NSString *formato, BOOL conectada, CMSampleBufferRef esperada) {
    id saida = novaSaida(nil, conectada ? [NSObject new] : nil);
    guardar(saida, "liveFormat", formato);
    guardar(saida, "esperada", [NSValue valueWithPointer:esperada]);
    return saida;
}

static id novaEntradaDoGNR(NSString *formato) {
    Class classe = classeSimples("EntradaDoGNRFalsa");
    if (!class_getInstanceMethod(classe, sel_registerName("liveFormat"))) getterDeObjeto(classe, "liveFormat");
    id entrada = [classe new];
    guardar(entrada, "liveFormat", formato);
    return entrada;
}

static void cenasDoGNR(void) {
    zerar();
    CMSampleBufferRef marcada = novaAmostra(4, 6);
    marcarComConfiguracao(marcada, 61);
    id saida = novaSaidaDoGNR(@"Saida 4 x 6 BGRA", YES, marcada);
    id no = novoNoDoGNR(@[saida]);
    bridgeGNRRender(no, NULL, marcada, novaEntradaDoGNR(@"Entrada"));
    conferir(@"GNR: formato compatível vai direto para a saída sem chamar o original", diario, (@[@"emitiu:igual"]));
    conferirNumero(@"GNR: conta o desvio", g_photoGNRBypasses, 1);
    conferir(@"GNR: grava o último quadro compatível", g_lastGNRFrame, (@{
        @"connectedOutputs": @1, @"inputFormat": @"Entrada", @"outputFormat": @"Saida 4 x 6 BGRA",
        @"sampleDimensions": @"4 x 6", @"samplePixelFormat": @"BGRA", @"compatible": @YES}));

    zerar();
    saida = novaSaidaDoGNR(@"Saida 8 x 6 BGRA", YES, marcada);
    bridgeGNRRender(novoNoDoGNR(@[saida]), NULL, marcada, novaEntradaDoGNR(@"Entrada"));
    conferir(@"GNR: dimensão diferente chama o original", diario, (@[@"original:gnr"]));
    conferirNumero(@"GNR: dimensão diferente não conta desvio", g_photoGNRBypasses, 0);
    conferir(@"GNR: dimensão diferente grava compatível falso", ((NSDictionary *)g_lastGNRFrame)[@"compatible"], @NO);

    zerar();
    saida = novaSaidaDoGNR(@"Saida 4 x 6 420f", YES, marcada);
    bridgeGNRRender(novoNoDoGNR(@[saida]), NULL, marcada, novaEntradaDoGNR(@"Entrada"));
    conferir(@"GNR: formato de pixel diferente chama o original", diario, (@[@"original:gnr"]));

    zerar();
    id outra = novaSaidaDoGNR(@"Saida 4 x 6 BGRA", YES, marcada);
    bridgeGNRRender(novoNoDoGNR(@[novaSaidaDoGNR(@"Saida 4 x 6 BGRA", YES, marcada), outra]), NULL, marcada, novaEntradaDoGNR(@"Entrada"));
    conferir(@"GNR: duas saídas conectadas chamam o original", diario, (@[@"original:gnr"]));
    conferir(@"GNR: duas saídas conectadas gravam <nil> como formato de saída", g_lastGNRFrame, (@{
        @"connectedOutputs": @2, @"inputFormat": @"Entrada", @"outputFormat": @"<nil>",
        @"sampleDimensions": @"4 x 6", @"samplePixelFormat": @"BGRA", @"compatible": @NO}));

    zerar();
    id desconectada = novaSaidaDoGNR(@"Saida 4 x 6 BGRA", NO, marcada);
    bridgeGNRRender(novoNoDoGNR(@[desconectada, novaSaidaDoGNR(@"Saida 4 x 6 BGRA", YES, marcada)]), NULL, marcada, nil);
    conferir(@"GNR: saída sem conexão não conta", ((NSDictionary *)g_lastGNRFrame)[@"connectedOutputs"], @1);
    conferir(@"GNR: sem entrada grava <nil> como formato de entrada", ((NSDictionary *)g_lastGNRFrame)[@"inputFormat"], @"<nil>");
    conferir(@"GNR: sem entrada ainda desvia pela saída única", diario, (@[@"emitiu:igual"]));

    zerar();
    bridgeGNRRender(novoNoDoGNR(@"não é lista"), NULL, marcada, novaEntradaDoGNR(@"Entrada"));
    conferir(@"GNR: saídas que não são lista contam zero", ((NSDictionary *)g_lastGNRFrame)[@"connectedOutputs"], @0);
    conferir(@"GNR: sem saída chama o original", diario, (@[@"original:gnr"]));

    zerar();
    CMSampleBufferRef semImagem = amostraSemImagem();
    marcarComConfiguracao(semImagem, 62);
    bridgeGNRRender(novoNoDoGNR(@[novaSaidaDoGNR(@" 0 x 0 ", YES, semImagem)]), NULL, semImagem, novaEntradaDoGNR(@"Entrada"));
    conferir(@"GNR: amostra sem imagem grava 0 x 0 e formato vazio", g_lastGNRFrame, (@{
        @"connectedOutputs": @1, @"inputFormat": @"Entrada", @"outputFormat": @" 0 x 0 ",
        @"sampleDimensions": @"0 x 0", @"samplePixelFormat": @"", @"compatible": @NO}));
    conferir(@"GNR: amostra sem imagem chama o original", diario, (@[@"original:gnr"]));
    CFRelease(semImagem);

    zerar();
    CMSampleBufferRef solta = novaAmostra(4, 6);
    bridgeGNRRender(no, NULL, solta, nil);
    conferir(@"GNR: amostra sem configuração só chama o original", diario, (@[@"original:gnr"]));
    conferir(@"GNR: amostra sem configuração não grava", g_lastGNRFrame, nil);
    CFRelease(solta);

    zerar();
    g_enabled = NO;
    bridgeGNRRender(no, NULL, marcada, nil);
    conferir(@"GNR: sem concessão só chama o original", diario, (@[@"original:gnr"]));
    conferir(@"GNR: sem concessão não grava", g_lastGNRFrame, nil);

    zerar();
    bridgeGNRRender(no, NULL, NULL, nil);
    conferir(@"GNR: amostra nula só chama o original", diario, (@[@"original:gnr"]));
    CFRelease(marcada);
}

int main(void) {
    setvbuf(stdout, NULL, _IOLBF, 0);
    @autoreleasepool {
        cenasDoDispositivo();
        cenasDoFluxo();
        cenasDoRenderDaMaquina();
        cenasDoManejoEDoCompleto();
        cenasDaEmissao();
        cenasDoCoordenador();
        cenasDoGNR();
    }
    printf(falhas ? "FOTO: %d FALHAS\n" : "FOTO: TODOS OS TESTES PASSARAM\n", falhas);
    return falhas ? 1 : 0;
}
