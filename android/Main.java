package in.slotzo.mobile;
import android.app.*;
import android.os.Bundle;
import android.graphics.drawable.GradientDrawable;
import android.view.*;
import android.widget.*;
import java.net.*;
import java.io.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.json.*;

public class Main extends Activity {
 final int ink=0xff101829,lime=0xffc1fa45;
 final String[] names={"PlayArena Sports Hub","KickZone Football Turf","Boundary Park","Baseline Club","Hoops Arena","Blue Lane Pool","Sunset Courts","Spin Studio","Rally Club","Pickleball Arena","BattleGrid Paintball","Football Turf","Box Cricket Club","Whitefield Badminton"};
 final String[] sports={"Badminton","Football","Cricket","Tennis","Basketball","Swimming","Volleyball","Table Tennis","Badminton","Pickleball","Paintball","Football","Box Cricket","Badminton"};
 final int[] cost={600,1200,900,600,550,250,700,300,350,400,499,700,800,400};
 final int[] photos={6,2,3,7,4,5,8,9,1,7,0,2,3,6};
 final ZoneId ist=ZoneId.of("Asia/Kolkata");
 final ExecutorService worker=Executors.newSingleThreadExecutor();
 LinearLayout page;
 boolean sub,busy;
 volatile String cookie="";
 final String[] areas={"Koramangala","HSR Layout","Whitefield","Koramangala","Indiranagar","HSR Layout","Whitefield","Koramangala","Indiranagar","Whitefield","RR Nagar","Sarjapur","Indiranagar","Whitefield"};
 String lastSearch="",account="";
 boolean savedOnly;
 android.content.SharedPreferences favorites(){return getSharedPreferences("favorites-"+account,MODE_PRIVATE);}
 int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
 public void onCreate(Bundle b){
  super.onCreate(b);
  getWindow().setStatusBarColor(ink);
  getWindow().setNavigationBarColor(ink);
  login(false);
 }
 protected void onDestroy(){worker.shutdownNow();super.onDestroy();}
 public void onBackPressed(){if(busy)return;if(sub)home(lastSearch);else super.onBackPressed();}
 void screen(String title,boolean secondary){
  sub=secondary;
  ScrollView scroll=new ScrollView(this);
  scroll.setBackgroundColor(ink);
  scroll.setOnApplyWindowInsetsListener((v,i)->{
   if(android.os.Build.VERSION.SDK_INT>=35)v.setPadding(i.getSystemWindowInsetLeft(),i.getSystemWindowInsetTop(),i.getSystemWindowInsetRight(),i.getSystemWindowInsetBottom());
   return i;
  });
  page=new LinearLayout(this);page.setOrientation(1);
  page.setPadding(dp(18),dp(26),dp(18),dp(32));
  scroll.addView(page);setContentView(scroll);
  if(sub)button("‹   Back to venues",()->home(lastSearch),false);
  text(title,30,lime);
 }
 void add(View v,int height){
  LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,height);
  p.bottomMargin=dp(10);page.addView(v,p);
 }
 TextView text(String s,int size,int color){
  TextView t=new TextView(this);t.setText(s);t.setTextSize(size);t.setTextColor(color);
  if(size>=19)t.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
  add(t,-2);return t;
 }
 void box(TextView v,int color){
  GradientDrawable bg=new GradientDrawable();bg.setColor(color);bg.setCornerRadius(dp(17));v.setBackground(bg);
  v.setPadding(dp(16),dp(14),dp(16),dp(14));
 }
 void button(String label,Runnable action,boolean primary){
  Button b=new Button(this);b.setAllCaps(false);b.setText(label);b.setTextSize(16);
  b.setTextColor(primary?ink:-1);box(b,primary?lime:0xff243047);
  b.setOnClickListener(v->{if(!busy)action.run();});add(b,-2);
 }
 EditText field(String hint,int type){
  EditText f=new EditText(this);f.setHint(hint);f.setTextColor(ink);f.setHintTextColor(0xff596574);f.setSingleLine();f.setInputType(type);box(f,-1);add(f,-2);return f;
 }
 void photo(int n){
  if(n==0)return;
  ImageView img=new ImageView(this);img.setScaleType(ImageView.ScaleType.CENTER_CROP);
  android.graphics.BitmapFactory.Options options=new android.graphics.BitmapFactory.Options();
  options.inSampleSize=2;
  img.setImageBitmap(android.graphics.BitmapFactory.decodeResource(getResources(),getResources().getIdentifier("photo"+n,"drawable",getPackageName()),options));
  GradientDrawable bg=new GradientDrawable();bg.setColor(ink);bg.setCornerRadius(dp(20));img.setBackground(bg);img.setClipToOutline(true);
  add(img,dp(145));
 }
 void openPortal(String page){
  try{startActivity(new android.content.Intent(android.content.Intent.ACTION_VIEW,android.net.Uri.parse("https://slotzo.in/"+page+".html")));}
  catch(android.content.ActivityNotFoundException e){toast("Open slotzo.in/"+page+".html in a browser.");}
 }
 void login(boolean create){
  screen("SlotZo.",false);photo(6);text("Find your court. Play your game.",22,-1);
  EditText name=field("Username",1),pass=field("Password · 8+ characters",129);
  button(create?"Create account":"Sign in",()->{
   String user=name.getText().toString().trim().toLowerCase(Locale.ROOT);
   if(!user.matches("[a-z0-9_]{3,24}")||pass.length()<8){toast("Use 3–24 letters, numbers or underscores and a password of at least 8 characters.");return;}
   api("session","POST",json("action",create?"signup":"login","username",user,"password",pass.getText().toString()),s->{
    account=new JSONObject(s).getString("account");savedOnly=false;home("");
   });
  },true);
  button(create?"Back to sign in":"Create a new account",()->login(!create),false);
  button("Venue owner login ↗",()->openPortal("owners"),false);
 }
 void home(String search){
  lastSearch=search;
  screen("SlotZo.",false);text("BENGALURU   /   DEMO VENUES",13,-1);
  button("My bookings",this::bookings,true);
  button("Owner-listed venues ↗",()->openPortal("venues"),false);
  button("Account",this::settings,false);
  button(savedOnly?"Show all venues":"★   Saved venues",()->{savedOnly=!savedOnly;home("");},false);
  EditText query=field("Sport, area or venue",1);query.setText(search);
  query.setImeOptions(android.view.inputmethod.EditorInfo.IME_ACTION_SEARCH);
  query.setOnEditorActionListener((v,action,event)->{home(v.getText().toString().trim());return true;});
  button("Search",()->home(query.getText().toString().trim()),false);
  if(!search.isEmpty())button("Clear search",()->home(""),false);
  boolean found=false;
  for(int i=0;i<names.length;i++){
   final int id=i;
   if(savedOnly&&!favorites().getBoolean(""+i,false))continue;
   if(!(names[i]+" "+sports[i]+" "+areas[i]).toLowerCase(Locale.ROOT).contains(search.toLowerCase(Locale.ROOT)))continue;
   found=true;photo(photos[i]);button(names[i]+"\n"+areas[i]+" · "+sports[i]+" · ₹"+cost[i]+" →",()->slots(id,LocalDate.now(ist)),false);
  }
  if(!found)text(savedOnly?"No matches. Open a venue and tap Save venue to keep it here on this phone.":"No matches. Try another area or sport.",16,-1);
 }
 void settings(){
  screen("My account",true);
  button("Manage my venues ↗",()->openPortal("owners"),false);
  button("Sign out",()->api("session","POST",json("action","logout"),s->{cookie="";login(false);}),false);
  text("Delete account",20,-1);
  text("Request removal of your sign-in account, sessions and demo bookings. Requests are reviewed manually. Clear app storage separately to remove local preferences.",15,-1);
  button("Request account deletion",()->confirm("Request permanent deletion of this account and its bookings?",()->api("session","POST",json("action","requestDeletion","confirm","DELETE"),s->{
   if(new JSONObject(s).getBoolean("requested"))text("Request received. Pending manual review.",16,lime);
  })),false);
 }
 void slots(int id,LocalDate date){
  api("bookings?id="+id+"&d="+date,"GET",null,s->{
   JSONArray taken=new JSONArray(s);
   screen(names[id],true);photo(photos[id]);text("60 minutes · ₹"+cost[id]+" · IST",16,-1);
   text(areas[id]+" · "+sports[id],16,-1);
   boolean saved=favorites().getBoolean(""+id,false);
   button(saved?"★   Remove from saved":"☆   Save venue",()->{
    favorites().edit().putBoolean(""+id,!saved).apply();slots(id,date);
   },false);
   button(date+"   ·   Change date",()->{
    DatePickerDialog picker=new DatePickerDialog(this,(v,y,m,d)->slots(id,LocalDate.of(y,m+1,d)),date.getYear(),date.getMonthValue()-1,date.getDayOfMonth());
    picker.getDatePicker().setMinDate(System.currentTimeMillis());
    picker.getDatePicker().setMaxDate(System.currentTimeMillis()+365L*86400000);
    picker.show();
   },false);
   int count=0;
   for(String time:new String[]{"07:00","09:00","15:00","17:00","19:00","21:00"}){
    if(!future(date.toString(),time)||taken.toString().contains(time))continue;
    count++;
    button(time,()->confirm("Book "+names[id]+"?\n"+date+" · "+time+" IST · ₹"+cost[id]+"\nDemo only. No payment or real reservation.",()->api("bookings","POST",json("id",id,"d",date.toString(),"t",time),result->bookings())),true);
   }
   if(count==0)text("No slots left. Choose another date.",17,-1);
  });
 }
 boolean future(String date,String time){return LocalDateTime.parse(date+"T"+time).isAfter(LocalDateTime.now(ist));}
 void bookings(){
  api("bookings","GET",null,s->{
   JSONArray list=new JSONArray(s);screen("My bookings",true);
   if(list.length()==0)text("No demo bookings yet.",16,-1);
   for(int i=0;i<list.length();i++){
    JSONObject item=list.getJSONObject(i);
    int id=item.getInt("id");String d=item.getString("d"),t=item.getString("t");
    text(names[id],20,-1);text(d+" · "+t+" IST · ₹"+item.getString("total")+" · Demo",15,-1);
    button("Book again",()->slots(id,LocalDate.now(ist)),false);
    if(future(d,t))button("Cancel booking",()->confirm("Cancel "+names[id]+" on "+d+" at "+t+"?",()->api("bookings","DELETE",json("id",id,"d",d,"t",t),result->bookings())),false);
   }
  });
 }
 void confirm(String message,Runnable yes){
  new AlertDialog.Builder(this).setMessage(message).setNegativeButton("Back",null).setPositiveButton("Confirm",(dialog,i)->yes.run()).show();
 }
 JSONObject json(Object... args){
  JSONObject obj=new JSONObject();
  try{for(int i=0;i<args.length;i+=2)obj.put((String)args[i],args[i+1]);}catch(JSONException e){throw new IllegalArgumentException(e);}
  return obj;
 }
 void toast(String s){Toast.makeText(this,s,Toast.LENGTH_LONG).show();}
 interface Result{void accept(String s)throws Exception;}
 void api(String path,String method,JSONObject body,Result success){
  if(busy)return;
  busy=true;
  ProgressBar progress=new ProgressBar(this);
  FrameLayout.LayoutParams params=new FrameLayout.LayoutParams(dp(52),dp(52),Gravity.CENTER);
  addContentView(progress,params);
  worker.execute(()->{
   HttpURLConnection c=null;
   try{
    c=(HttpURLConnection)new URL("https://slotzo.in/api/"+path).openConnection();
    c.setInstanceFollowRedirects(false);c.setUseCaches(false);
    c.setConnectTimeout(10000);c.setReadTimeout(15000);c.setRequestMethod(method);
    if(!cookie.isEmpty())c.setRequestProperty("Cookie",cookie);
    if(body!=null){
     c.setRequestProperty("Origin","https://slotzo.in");c.setRequestProperty("X-Slotzo","1");
     c.setRequestProperty("Content-Type","application/json");c.setDoOutput(true);
     try(OutputStream out=c.getOutputStream()){out.write(body.toString().getBytes("UTF-8"));}
    }
    int status=c.getResponseCode();
    if(status==401&&!path.equals("session")){cookie="";runOnUiThread(()->login(false));return;}
    if(status<200||status>=300){
     String error=status==409?"Slot taken. Refresh availability.":status==429?"Too many attempts. Try later.":path.equals("session")?"Check your account details and try again.":"Request failed. Check My bookings.";
     runOnUiThread(()->toast(error));return;
    }
    if(path.equals("session")&&!"logout".equals(body.optString("action"))){
     String value=c.getHeaderField("Set-Cookie");
     if(value==null||!value.startsWith("__Host-slotzo-session="))throw new IOException();
     cookie=value.split(";")[0];
    }
    StringBuilder buffer=new StringBuilder();
    try(BufferedReader reader=new BufferedReader(new InputStreamReader(c.getInputStream(),"UTF-8"))){
     String line;while((line=reader.readLine())!=null)buffer.append(line);
    }
    runOnUiThread(()->{if(!isDestroyed())try{success.accept(buffer.toString());}catch(Exception e){toast("Could not load data.");}});
   }catch(Exception e){runOnUiThread(()->toast("Connection failed. Check your network and My bookings."));}
   finally{
    if(c!=null)c.disconnect();
    runOnUiThread(()->{busy=false;if(progress.getParent() instanceof ViewGroup)((ViewGroup)progress.getParent()).removeView(progress);});
   }
  });
 }
}
