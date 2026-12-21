import com.android.apksig.ApkVerifier;
import java.io.File;
import java.security.MessageDigest;
import java.security.cert.X509Certificate;
import java.util.List;

public class InspectApk {
    static String hex(byte[] b) {
        StringBuilder sb = new StringBuilder();
        for (byte x : b) sb.append(String.format("%02X", x));
        return sb.toString();
    }
    public static void main(String[] args) throws Exception {
        ApkVerifier.Result result = new ApkVerifier.Builder(new File(args[0])).build().verify();
        System.out.println("verified=" + result.isVerified());
        System.out.println("v1=" + result.isVerifiedUsingV1Scheme()
                + " v2=" + result.isVerifiedUsingV2Scheme()
                + " v3=" + result.isVerifiedUsingV3Scheme()
                + " v31=" + result.isVerifiedUsingV31Scheme());
        List<X509Certificate> certs = result.getSignerCertificates();
        System.out.println("signer count=" + certs.size());
        for (X509Certificate c : certs) {
            String sha256 = hex(MessageDigest.getInstance("SHA-256").digest(c.getEncoded()));
            System.out.println("  subject=" + c.getSubjectX500Principal().getName());
            System.out.println("  SHA256=" + sha256);
            System.out.println("  validFrom=" + c.getNotBefore() + " validTo=" + c.getNotAfter());
        }
        System.out.println("errors=" + result.getErrors());
    }
}
