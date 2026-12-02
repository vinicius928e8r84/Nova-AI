THEOS_PACKAGE_SCHEME = rootless
TARGET = iphone:clang:16.5:16.0
ARCHS = arm64

include $(THEOS)/makefiles/common.mk

TWEAK_NAME = NovaModel NovaThermal
NovaModel_FILES = Tweak.m Configuracao.m GanchosMobileGestalt.m GanchosSysctl.m GanchosUIDevice.m
NovaModel_CFLAGS = -fobjc-arc -Wno-unused-function -fvisibility=hidden
NovaModel_FRAMEWORKS = Foundation

NovaThermal_FILES = termico/Tweak.m termico/Controle.m termico/Decisao.m
NovaThermal_CFLAGS = -fobjc-arc -Wno-unused-function -fvisibility=hidden
NovaThermal_FRAMEWORKS = Foundation

include $(THEOS_MAKE_PATH)/tweak.mk

TOOL_NAME = novamodel novathermal
novamodel_FILES = main.m ArquivoDeControle.m ArquivoJSON.m BancoDeModelos.m Comandos.m ModeloReal.m
novamodel_CFLAGS = -fobjc-arc -Wall -fvisibility=hidden
novamodel_FRAMEWORKS = Foundation
novamodel_CODESIGN_FLAGS = -Sentitlements.plist

novathermal_FILES = termico/ler.m
novathermal_CFLAGS = -fobjc-arc -Wall
novathermal_FRAMEWORKS = Foundation

include $(THEOS_MAKE_PATH)/tool.mk
