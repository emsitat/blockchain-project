import solcx
solcx.install_solc("0.8.24")
print('installed:', solcx.get_installed_solc_versions())
print('install_folder:', solcx.get_solcx_install_folder())
