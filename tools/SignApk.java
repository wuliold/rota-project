import com.android.apksig.ApkSigner;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.cert.X509Certificate;
import java.util.ArrayList;
import java.util.List;

public class SignApk {
    public static void main(String[] args) throws Exception {
        String inputApk = args[0];
        String outputApk = args[1];
        String ksPath = args[2];
        String storePass = args[3];
        String alias = args[4];

        KeyStore ks = KeyStore.getInstance("PKCS12");
        try (InputStream in = new FileInputStream(ksPath)) {
            ks.load(in, storePass.toCharArray());
        }
        PrivateKey privateKey = (PrivateKey) ks.getKey(alias, storePass.toCharArray());
        X509Certificate cert = (X509Certificate) ks.getCertificate(alias);
        List<X509Certificate> certs = new ArrayList<>();
        certs.add(cert);

        ApkSigner.SignerConfig signerConfig = new ApkSigner.SignerConfig.Builder(
                alias, privateKey, certs).build();
        List<ApkSigner.SignerConfig> signerConfigs = new ArrayList<>();
        signerConfigs.add(signerConfig);

        new ApkSigner.Builder(signerConfigs)
                .setInputApk(new File(inputApk))
                .setOutputApk(new File(outputApk))
                .setMinSdkVersion(28)
                .setV1SigningEnabled(true)
                .setV2SigningEnabled(true)
                .setV3SigningEnabled(true)
                .build()
                .sign();
        System.out.println("SIGNED_OK: " + outputApk);
    }
}
