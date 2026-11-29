import { spawnSync } from 'node:child_process';
import { mkdirSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const android = fileURLToPath(new URL('.', import.meta.url));
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
const suffix = process.platform === 'win32' ? '.exe' : '';
const output = resolve(process.argv[2] || join(android, 'estacao-iris-teste.apk'));
if (!sdk) throw new Error('Defina ANDROID_HOME com o caminho do Android SDK.');
const platform = join(sdk, 'platforms', 'android-35', 'android.jar');
const tools = join(sdk, 'build-tools', '35.0.0');
if (!existsSync(platform) || !existsSync(join(tools, `aapt2${suffix}`))) {
    throw new Error('Instale a plataforma Android 35 e Build Tools 35.0.0 no Android SDK.');
}

const executable = name => process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', `${name}${suffix}`) : `${name}${suffix}`;
const tool = name => join(tools, `${name}${suffix}`);
function run(bin, args) {
    const result = spawnSync(bin, args, { stdio: 'inherit' });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`${bin} terminou com código ${result.status ?? result.signal}`);
}

const cacheDir = join(android, '.build');
mkdirSync(cacheDir, { recursive: true });
mkdirSync(dirname(output), { recursive: true });
const build = mkdtempSync(join(cacheDir, 'apk-'));
const key = resolve(process.env.IRIS_APK_TEST_KEYSTORE || join(cacheDir, 'iris-test.keystore'));
const compiled = join(build, 'resources.zip');
const classes = join(build, 'classes');
const jar = join(build, 'game.jar');
const unsigned = join(build, 'unsigned.apk');
const aligned = join(build, 'aligned.apk');
const dex = join(build, 'dex');
const signer = join(tools, 'lib', 'apksigner.jar');
const signatureEnv = { ...process.env, IRIS_APK_TEST_PASSWORD: 'android' };

try {
    mkdirSync(classes);
    mkdirSync(dex);
    // A chave local é apenas para APKs de teste. A assinatura de publicação é separada.
    if (!existsSync(key)) {
        run(executable('keytool'), ['-genkeypair', '-keystore', key, '-alias', 'iris-test', '-keyalg', 'RSA', '-keysize', '2048',
            '-validity', '3650', '-dname', 'CN=Estacao Iris Teste', '-storepass', 'android', '-keypass', 'android']);
    }
    run(tool('aapt2'), ['compile', '--dir', join(android, 'res'), '-o', compiled]);
    run(tool('aapt2'), ['link', '-I', platform, '--manifest', join(android, 'AndroidManifest.xml'), '-o', unsigned, compiled]);
    run(executable('javac'), ['--release', '8', '-encoding', 'UTF-8', '-classpath', platform, '-d', classes,
        join(android, 'src', 'com', 'estacaoiris', 'mobile', 'MainActivity.java')]);
    run(executable('jar'), ['--create', '--file', jar, '-C', classes, '.']);
    run(executable('java'), ['-cp', join(tools, 'lib', 'd8.jar'), 'com.android.tools.r8.D8',
        '--release', '--min-api', '24', '--lib', platform, '--output', dex, jar]);
    run(executable('jar'), ['--update', '--file', unsigned, '-C', dex, 'classes.dex']);
    run(tool('zipalign'), ['-p', '-f', '4', unsigned, aligned]);
    const sign = spawnSync(executable('java'), ['-jar', signer, 'sign', '--ks', key, '--ks-key-alias', 'iris-test',
        '--ks-pass', 'env:IRIS_APK_TEST_PASSWORD', '--key-pass', 'env:IRIS_APK_TEST_PASSWORD', '--out', output, aligned],
    { stdio: 'inherit', env: signatureEnv });
    if (sign.error) throw sign.error;
    if (sign.status !== 0) throw new Error('Falha na assinatura do APK de teste.');
    run(executable('java'), ['-jar', signer, 'verify', '--verbose', '--print-certs', output]);
    run(tool('zipalign'), ['-c', '4', output]);
    run(tool('aapt2'), ['dump', 'badging', output]);
} finally {
    rmSync(build, { recursive: true, force: true });
}
