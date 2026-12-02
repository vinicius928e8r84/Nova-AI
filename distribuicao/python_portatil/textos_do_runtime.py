RUN_PYTHON = '''#!/bin/sh
nova_runtime=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
export PYTHONHOME="$nova_runtime/Python.framework/Versions/3.15"
export PYTHONNOUSERSITE=1
export PYTHONDONTWRITEBYTECODE=1
export SSL_CERT_FILE="$PYTHONHOME/lib/python3.15/site-packages/certifi/cacert.pem"
export REQUESTS_CA_BUNDLE="$SSL_CERT_FILE"
unset PYTHONPATH
exec "$PYTHONHOME/bin/python3.15" "$@"
'''
