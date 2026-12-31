from pathlib import Path as P
import os,tarfile,subprocess,fcntl,time
os.chdir(P(__file__).resolve().parents[1])
lock=open('logs/install.lock','w')
fcntl.flock(lock,fcntl.LOCK_EX)
snap=P('backups/before-v3')
subprocess.run(['sha256sum','-c','SHA256SUMS'],cwd=snap,check=True)
if not P('scripts/v3/genie.js').is_file():raise SystemExit('Версия 3 не установлена.')
stash=P('backups')/('saved-v3-'+str(time.time_ns()))
stash.mkdir(mode=0o700)
stage=stash/'stage';stage.mkdir()
with tarfile.open(snap/'project.tar') as tf:
 tf.extractall(stage,filter='data')
# No dconf or unrelated home files are replaced by this minor-version rollback.
for name in ['scripts','applets','configs','previews','tests','README.md']:
 old=P(name)
 old.rename(stash/name)
 (stage/name).rename(old)
P('rollback-v2.sh').rename(stash/'rollback-v2.sh')
print('Восстановлены файлы версии 2. Повторно войдите в сеанс для загрузки прежнего апплета.')
