package in.slotzo.mobile;
import android.app.*;
import android.os.Bundle;
import android.view.*;
import android.widget.*;
import android.webkit.*;
import java.net.URL;
import java.net.HttpURLConnection;
import java.io.*;
import java.util.Locale;
import org.json.JSONObject;

public class Main extends Activity {
 static final String SITE="https://slotzo.in";
 String APP;
 WebView web;
 ValueCallback<android.net.Uri[]> chooser;
 protected void onActivityResult(int request,int result,android.content.Intent data){
  super.onActivityResult(request,result,data);
  if(request==72){
   String id=data==null?null:data.getStringExtra("venue");
   if(result==RESULT_OK&&id!=null&&id.matches("[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}")){
    failed=false;
    if((SITE+"/mobile.html").equals(web.getUrl())){
     web.evaluateJavascript("typeof openNativeVenue==='function' && !!window.player && (openNativeVenue('"+id+"'),true)",ok->{
      if(!"true".equals(ok))web.loadUrl(APP+"?venue="+id);
     });
    }else web.loadUrl(APP+"?venue="+id);
   }else if(failed)retry();
   return;
  }
  if(request!=71||chooser==null)return;
  java.util.ArrayList<android.net.Uri> files=new java.util.ArrayList<>();
  if(result==RESULT_OK&&data!=null){
   android.content.ClipData clip=data.getClipData();
   if(clip!=null){
    for(int i=0;i<clip.getItemCount();i++)files.add(clip.getItemAt(i).getUri());
   }else files.add(data.getData());
  }
  files.removeIf(uri->uri==null||!"content".equals(uri.getScheme()));
  chooser.onReceiveValue(files.isEmpty()?null:files.toArray(new android.net.Uri[0]));
  chooser=null;
 }
 boolean foreground,ownerLogin,busy,failed;
 android.content.Intent directory(){
  return new android.content.Intent().setClassName(this,"app.slotzo.installed.DirectoryActivity");
 }
 boolean hasDirectory(){
  try{getPackageManager().getActivityInfo(directory().getComponent(),0);return true;}
  catch(android.content.pm.PackageManager.NameNotFoundException ignored){return false;}
 }
 void toast(String message){Toast.makeText(this,message,Toast.LENGTH_LONG).show();}
 public void onCreate(Bundle state){
  super.onCreate(state);
  if(android.os.Build.VERSION.SDK_INT>=33){
   getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
     android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,this::navigateBack);
  }
  APP=SITE+"/mobile.html";
  getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
  web=new WebView(this);
  FrameLayout shell=new FrameLayout(this);
  shell.setBackgroundColor(-1);
  shell.setOnApplyWindowInsetsListener((v,i)->{
   if(android.os.Build.VERSION.SDK_INT>=35)v.setPadding(i.getSystemWindowInsetLeft(),i.getSystemWindowInsetTop(),i.getSystemWindowInsetRight(),i.getSystemWindowInsetBottom());
   return i;
  });
  shell.addView(web,-1,-1);setContentView(shell);
  WebSettings settings=web.getSettings();
  settings.setAllowFileAccess(false);
  settings.setAllowContentAccess(true);
  settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
  settings.setJavaScriptEnabled(true);
  settings.setDomStorageEnabled(true);
  settings.setUserAgentString(settings.getUserAgentString()+" SlotZoAndroid/2.3 PhoneAlerts/1"+(hasDirectory()?" NativeDirectory/1":""));
  settings.setCacheMode(WebSettings.LOAD_DEFAULT);
  web.setWebChromeClient(new WebChromeClient(){
   public boolean onShowFileChooser(WebView view,ValueCallback<android.net.Uri[]> result,FileChooserParams params){
    if(view.getUrl()==null||!view.getUrl().startsWith(SITE+"/")||chooser!=null)return false;
    android.content.Intent pick=new android.content.Intent(android.content.Intent.ACTION_OPEN_DOCUMENT);
    pick.addCategory(android.content.Intent.CATEGORY_OPENABLE);
    pick.setType("image/*");
    pick.putExtra(android.content.Intent.EXTRA_ALLOW_MULTIPLE,true);
    chooser=result;
    try{startActivityForResult(pick,71);}
    catch(android.content.ActivityNotFoundException e){chooser=null;result.onReceiveValue(null);toast("No image picker available.");}
    return true;
   }
  });
  web.setWebViewClient(new WebViewClient(){
   public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){
    if(!request.isForMainFrame())return true;
    android.net.Uri uri=request.getUrl();
    if("https".equals(uri.getScheme())&&"slotzo.in".equals(uri.getAuthority()))return false;
    if(request.hasGesture()&&"https".equals(uri.getScheme())&&
       ("rzp.io".equals(uri.getAuthority())||"rzp.in".equals(uri.getAuthority())||"razorpay.com".equals(uri.getAuthority()))){
     openUpdate(uri.toString());return true;
    }
    if("slotzo".equals(uri.getScheme())&&request.hasGesture()){
     if("alerts".equals(uri.getHost())){Alerts.configure(Main.this,uri.getQueryParameter("account"));return true;}
     if("google".equals(uri.getHost())){
      ownerLogin="owner".equals(uri.getPathSegments().isEmpty()?"":uri.getLastPathSegment());
      googleLogin();
     }else if("directory".equals(uri.getHost())&&hasDirectory()&&view.getUrl()!=null&&view.getUrl().startsWith(SITE+"/mobile.html")){
      startActivityForResult(directory(),72);
     }else if("updates".equals(uri.getHost()))checkUpdate(true);
    }
    return true;
   }
   public void onReceivedError(WebView v,WebResourceRequest req,WebResourceError err){
    if(req.isForMainFrame())retry();
   }
   public void onReceivedHttpError(WebView v,WebResourceRequest req,WebResourceResponse res){
    if(req.isForMainFrame()&&res.getStatusCode()>=400)retry();
   }
  });
  web.loadUrl(APP+(getIntent().getIntExtra("openTab",0)==7?"?community=1":""));
 }
 void retry(){
  if(isFinishing()||isDestroyed())return;
  failed=true;
  AlertDialog.Builder dialog=new AlertDialog.Builder(this).setTitle("Couldn’t load SlotZo")
   .setMessage("Check your internet connection and try again.").setCancelable(false)
   .setPositiveButton("Retry",(d,i)->{failed=false;web.loadUrl(APP);}).setNegativeButton("Exit",(d,i)->finish());
  if(hasDirectory())dialog.setNeutralButton("Venue directory",(d,i)->startActivityForResult(directory(),72));
  dialog.show();
 }
 protected void onDestroy(){web.destroy();super.onDestroy();}
 @Override public boolean onKeyUp(int key,KeyEvent event){
  if(android.os.Build.VERSION.SDK_INT<33&&key==KeyEvent.KEYCODE_BACK&&!event.isCanceled()){
   navigateBack();return true;
  }
  return super.onKeyUp(key,event);
 }
 void navigateBack(){
  web.evaluateJavascript("window.slotzoBack ? window.slotzoBack() : false",handled->{
   if(!"true".equals(handled)){if(web.canGoBack())web.goBack();else finish();}
  });
 }
 protected void onResume(){
  super.onResume();foreground=true;
  if(!checkingUpdate&&android.os.SystemClock.elapsedRealtime()-lastCheck>=900000)checkUpdate(false);
 }
 boolean checkingUpdate;
 long lastCheck=-900000;
 AlertDialog updateDialog;
 void openUpdate(String url){
  try{startActivity(new android.content.Intent(android.content.Intent.ACTION_VIEW,android.net.Uri.parse(url)));}
  catch(android.content.ActivityNotFoundException e){toast("Open "+url+" in your browser.");}
 }
 void checkUpdate(boolean manual){
  if(checkingUpdate||updateDialog!=null)return;
  if("com.android.vending".equals(getPackageManager().getInstallerPackageName(getPackageName()))){
   if(manual)openUpdate("https://play.google.com/store/apps/details?id="+getPackageName());
   return;
  }
  checkingUpdate=true;
  lastCheck=android.os.SystemClock.elapsedRealtime();
  if(manual)toast("Checking for updates…");
  new Thread(()->{
   HttpURLConnection connection=null;
   try{
    connection=(HttpURLConnection)new URL(SITE+"/android-release.json").openConnection();
    connection.setUseCaches(false);connection.setInstanceFollowRedirects(false);
    connection.setConnectTimeout(6000);connection.setReadTimeout(6000);
    connection.setRequestProperty("Cache-Control","no-cache");
    if(connection.getResponseCode()!=200)throw new IOException();
    StringBuilder body=new StringBuilder();
    try(Reader stream=new InputStreamReader(connection.getInputStream(),"UTF-8")){
     int ch;
     while((ch=stream.read())!=-1){
      if(body.length()>4096)throw new IOException();
      body.append((char)ch);
     }
    }
    JSONObject release=new JSONObject(body.toString());
    int installed=getPackageManager().getPackageInfo(getPackageName(),0).versionCode;
    int latest=release.getInt("versionCode"),minimum=release.getInt("minimumVersionCode");
    String version=release.getString("versionName"),notes=release.getString("notes");
    if(!version.matches("[0-9]+([.][0-9]+){1,2}")||minimum<1||latest<minimum)throw new IOException();
    runOnUiThread(()->{
     checkingUpdate=false;
     if(!foreground||isFinishing()||isDestroyed()){lastCheck=-900000;return;}
     if(latest<=installed){if(manual)toast("SlotZo is up to date.");return;}
     boolean required=installed<minimum;
     AlertDialog.Builder dialog=new AlertDialog.Builder(this)
      .setTitle("SlotZo "+version+(required?" required":" available"))
      .setMessage(notes+"\n\nOpen the downloaded APK and tap Update to finish.")
      .setCancelable(!required)
      .setPositiveButton("Update now",(d,i)->{
       openUpdate(SITE+"/SlotZo-"+version+".apk");
       if(required)finish();
      });
     if(required)dialog.setNegativeButton("Exit",(d,i)->finish());
     else dialog.setNegativeButton("Later",null);
     updateDialog=dialog.create();
     updateDialog.setOnDismissListener(d->updateDialog=null);
     updateDialog.show();
    });
   }catch(Exception e){
    runOnUiThread(()->{
     checkingUpdate=false;lastCheck=android.os.SystemClock.elapsedRealtime()-840000;
     if(manual&&foreground)toast("Could not check for updates. Try again later.");
    });
   }finally{if(connection!=null)connection.disconnect();}
  },"SlotZo-update").start();
 }
 protected void onPause(){foreground=false;super.onPause();}

 String verifier;
 String hex(byte[] bytes){
  StringBuilder value=new StringBuilder();
  for(byte item:bytes)value.append(String.format(Locale.ROOT,"%02x",item));
  return value.toString();
 }
 void googleLogin(){
  try{
   byte[] random=new byte[32];
   new java.security.SecureRandom().nextBytes(random);
   verifier=hex(random);
   String challenge=hex(java.security.MessageDigest.getInstance("SHA-256").digest(verifier.getBytes("UTF-8")));
   startActivity(new android.content.Intent(android.content.Intent.ACTION_VIEW,android.net.Uri.parse(SITE+"/android-login.html#"+challenge)));
  }catch(Exception e){verifier=null;toast("Open a browser to continue with Google.");}
 }
 public void onRequestPermissionsResult(int code,String[] names,int[] results){
  super.onRequestPermissionsResult(code,names,results);
  if(code==85){
   if(getSystemService(NotificationManager.class).areNotificationsEnabled())Alerts.refresh(this);
   else new AlertDialog.Builder(this).setMessage("Phone alerts are off. You can enable them in Android settings.")
    .setPositiveButton("Settings",(d,i)->Alerts.systemSettings(this)).setNegativeButton("Later",null).show();
  }
 }
 protected void onNewIntent(android.content.Intent intent){
  super.onNewIntent(intent);
  if(intent.hasExtra("openTab")){
   web.loadUrl(APP+(intent.getIntExtra("openTab",0)==7?"?community=1":""));
   return;
  }
  android.net.Uri uri=intent.getData();
  if(uri==null||!"slotzo".equals(uri.getScheme())||!"signin".equals(uri.getHost())||verifier==null||busy)return;
  String code=uri.getQueryParameter("code");
  if(code==null||!code.matches("[0-9a-f]{64}"))return;
  String proof=verifier;verifier=null;

  busy=true;
  new Thread(()->{
   HttpURLConnection c=null;
   try{
    c=(HttpURLConnection)new URL(SITE+"/api/session").openConnection();
    c.setInstanceFollowRedirects(false);c.setConnectTimeout(10000);c.setReadTimeout(15000);
    c.setRequestMethod("POST");c.setDoOutput(true);
    c.setRequestProperty("Origin",SITE);c.setRequestProperty("X-Slotzo","1");
    c.setRequestProperty("Content-Type","application/json");
    JSONObject data=new JSONObject().put("action","mobileCode").put("code",code).put("verifier",proof);
    try(OutputStream out=c.getOutputStream()){out.write(data.toString().getBytes("UTF-8"));}
    if(c.getResponseCode()!=200)throw new IOException();
    String value=c.getHeaderField("Set-Cookie");
    if(value==null||!value.startsWith("__Host-slotzo-session="))throw new IOException();
    runOnUiThread(()->{
     if(isDestroyed())return;
     CookieManager.getInstance().setCookie(SITE+"/",value,ok->{
      busy=false;
      if(isDestroyed())return;
      if(ok){CookieManager.getInstance().flush();web.loadUrl(APP+(ownerLogin?"?owner=1":""));}
      else toast("Please try signing in again.");
     });
    });
   }catch(Exception e){runOnUiThread(()->{busy=false;toast("Sign-in expired. Please retry.");});}
   finally{if(c!=null)c.disconnect();}
  },"SlotZo-login").start();
 }
}
