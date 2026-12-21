import com.android.apksig.ApkVerifier;
import java.io.File;

public class VerifyApk {
    public static void main(String[] args) throws Exception {
        ApkVerifier.Result result = new ApkVerifier.Builder(new File(args[0])).build().verify();
        System.out.println("verified=" + result.isVerified());
        System.out.println("v1Scheme=" + result.isVerifiedUsingV1Scheme());
        System.out.println("v2Scheme=" + result.isVerifiedUsingV2Scheme());
        System.out.println("v3Scheme=" + result.isVerifiedUsingV3Scheme());
        System.out.println("errors=" + result.getErrors());
        System.out.println("warnings=" + result.getWarnings());
    }
}
