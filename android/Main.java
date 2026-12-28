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
  getWindow().setStatusBarColor(-1);
  getWindow().setNavigationBarColor(paper);
  getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
  login(false);
 }
 protected void onDestroy(){timer.removeCallbacksAndMessages(null);worker.shutdownNow();super.onDestroy();}
 public void onBackPressed(){if(busy)return;if(sub)home(lastSearch);else super.onBackPressed();}
 final int paper=0xfff6f8ff,muted=0xff58667a;
 GradientDrawable surface(int color,int radius){
  GradientDrawable bg=new GradientDrawable();bg.setColor(color);bg.setCornerRadius(dp(radius));
  if(color==-1)bg.setStroke(dp(1),0xffe2e8f0);
  return bg;
 }
 TextView label(String s,int size,int color,boolean bold){
  TextView t=new TextView(this);t.setText(s);t.setTextSize(size);t.setTextColor(color);
  t.setTypeface(android.graphics.Typeface.create("sans-serif",bold?android.graphics.Typeface.BOLD:0));
  t.setLetterSpacing(size>20?-.04f:0);return t;
 }
 void screen(String title,boolean secondary){
  sub=secondary;
  boolean signed=!cookie.isEmpty();
  LinearLayout shell=new LinearLayout(this);shell.setOrientation(1);shell.setBackgroundColor(paper);
  shell.setOnApplyWindowInsetsListener((v,i)->{
   if(android.os.Build.VERSION.SDK_INT>=35)v.setPadding(i.getSystemWindowInsetLeft(),i.getSystemWindowInsetTop(),i.getSystemWindowInsetRight(),Math.max(i.getSystemWindowInsetBottom(),i.getStableInsetBottom()));
   return i;
  });
  LinearLayout top=new LinearLayout(this);top.setGravity(Gravity.CENTER_VERTICAL);
  top.setPadding(dp(18),0,dp(18),0);top.setBackgroundColor(-1);
  ImageView icon=new ImageView(this);icon.setImageResource(R.drawable.icon);
  top.addView(icon,dp(34),dp(34));
  TextView brand=label("  SlotZo.",24,ink,true);top.addView(brand,new LinearLayout.LayoutParams(0,-2,1));
  if(signed)brand.setOnClickListener(v->{if(!busy)home("");});
  TextView city=label(!signed&&ownerLogin?"Venue owner":"Bengaluru",13,ink,true);
  city.setBackground(surface(0xffe7fac9,18));city.setPadding(dp(12),dp(7),dp(12),dp(7));top.addView(city);
  shell.addView(top,-1,dp(62));
  ScrollView scroll=new ScrollView(this);scroll.setVerticalScrollBarEnabled(false);
  page=new LinearLayout(this);page.setOrientation(1);
  page.setPadding(dp(16),dp(16),dp(16),dp(32));
  scroll.addView(page);shell.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));
  if(signed){
   LinearLayout nav=new LinearLayout(this);nav.setPadding(dp(5),dp(5),dp(5),dp(5));
   nav.setElevation(dp(7));nav.setBackground(surface(-1,28));
   String[] captions={"Home","Venues","Bookings","Owner","Profile"};
   int[] icons={R.drawable.home,R.drawable.court,R.drawable.calendar,R.drawable.store,R.drawable.user};
   Runnable[] actions={()->home(""),()->directory(false),()->upcoming(false),()->directory(true),this::settings};
   int selected=title.equals("My account")?4:title.startsWith("Owner")||title.equals("Venue details")||title.equals("Venue bookings")?3:title.contains("reservations")||title.contains("bookings")?2:secondary?1:0;
   for(int i=0;i<5;i++){
    TextView item=label(captions[i],11,ink,true);item.setGravity(Gravity.CENTER);
    item.setCompoundDrawablesWithIntrinsicBounds(0,icons[i],0,0);item.setCompoundDrawablePadding(dp(3));
    if(i==selected)item.setBackground(surface(lime,22));
    Runnable action=actions[i];item.setOnClickListener(v->{if(!busy)action.run();});
    nav.addView(item,new LinearLayout.LayoutParams(0,-1,1));
   }
   LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,dp(66));p.setMargins(dp(10),dp(3),dp(10),dp(10));shell.addView(nav,p);
  }
  setContentView(shell);
  if(secondary)text(title,28,ink);
 }
 void hero(String first,String second,int image){
  FrameLayout frame=new FrameLayout(this);frame.setBackground(surface(ink,24));frame.setClipToOutline(true);
  frame.addView(picture(image),-1,-1);
  LinearLayout overlay=new LinearLayout(this);overlay.setOrientation(1);overlay.setGravity(Gravity.CENTER_VERTICAL);
  overlay.setPadding(dp(20),0,dp(12),0);
  overlay.setBackground(new GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT,new int[]{0xf507141c,0x9907141c,0x1807141c}));
  overlay.addView(label(first,30,-1,true));overlay.addView(label(second,30,lime,true));
  frame.addView(overlay,-1,-1);add(frame,dp(162));
 }
 void add(View v,int height){
  LinearLayout.LayoutParams p=new LinearLayout.LayoutParams(-1,height);
  p.bottomMargin=dp(10);page.addView(v,p);
 }
 TextView text(String s,int size,int color){
  TextView t=label(s,size,color==ink||size>=18?ink:muted,size>=19);
  add(t,-2);return t;
 }
 void box(TextView v,int color){
  v.setBackground(surface(color==lime?lime:-1,17));
  v.setTextColor(ink);
  v.setPadding(dp(16),dp(14),dp(16),dp(14));
 }
 void button(String label,Runnable action,boolean primary){
  Button b=new Button(this);b.setAllCaps(false);b.setText(label);b.setTextSize(15);b.setStateListAnimator(null);
  b.setTextColor(primary?ink:-1);box(b,primary?lime:0xff243047);
  b.setOnClickListener(v->{if(!busy)action.run();});add(b,-2);
 }
 EditText field(String hint,int type){
  EditText f=new EditText(this);f.setHint(hint);f.setTextColor(ink);f.setHintTextColor(0xff596574);f.setSingleLine();f.setInputType(type);box(f,-1);add(f,-2);return f;
 }
 ImageView picture(int n){
  ImageView img=new ImageView(this);img.setScaleType(ImageView.ScaleType.CENTER_CROP);
  android.graphics.BitmapFactory.Options options=new android.graphics.BitmapFactory.Options();
  options.inSampleSize=2;
  img.setImageBitmap(android.graphics.BitmapFactory.decodeResource(getResources(),getResources().getIdentifier("photo"+n,"drawable",getPackageName()),options));
  return img;
 }
 void photo(int n){
  if(n==0)return;
  ImageView img=picture(n);img.setBackground(surface(ink,20));img.setClipToOutline(true);
  add(img,dp(145));
 }
 boolean ownerLogin,foreground;
 Object active;
 final String calendarPath="venues?view=calendar";
 final android.os.Handler timer=new android.os.Handler(android.os.Looper.getMainLooper());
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
    connection=(HttpURLConnection)new URL("https://slotzo.in/android-release.json").openConnection();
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
       openUpdate("https://slotzo.in/SlotZo-"+version+".apk");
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
 void watch(String url,Result draw){
  LinearLayout target=page;
  TextView status=text("Checking availability…",13,0xffb5c4d6);
  int fixed=page.getChildCount();
  Runnable task=new Runnable(){
   String previous="";
   public void run(){
    if(target!=page||isDestroyed())return;
    if(foreground&&!busy){
     status.setText("Refreshing · IST");
     api(url,"GET",null,s->{
      if(page!=target)return;
      status.setText("Updated "+LocalTime.now(ist).withNano(0)+" IST · every 5s");
      String current=s+LocalDateTime.now(ist).getHour();
      if(!previous.equals(current)){
       page.removeViews(fixed,page.getChildCount()-fixed);
       draw.accept(s);previous=current;
      }
     },true);
    }
    timer.postDelayed(this,5000);
   }
  };
  timer.post(task);
 }
 void directory(boolean owner){
  api(owner?"venues":"venues?view=directory","GET",null,s->{
   JSONArray venues=new JSONArray(s);
   screen(owner?"Owner dashboard":"Listed venues",true);
   if(owner){
    button("Upcoming bookings",()->upcoming(true),true);
    button("＋ New venue",()->edit(new JSONObject()),false);
    text("MY VENUES   /   "+venues.length(),14,lime);
   }else{
    button("My upcoming reservations",()->upcoming(false),true);
    text("Owner listings · Verify details with the venue before visiting.",15,-1);
   }
   if(venues.length()==0)text("No venues yet.",17,-1);
   for(int i=0;i<venues.length();i++){
    JSONObject v=venues.getJSONObject(i);
    TextView card=text(v.getString("name")+"\n"+v.getString("sport")+" · "+v.getString("area")+"\n₹"+v.getInt("price")+" / hour"+(owner?(v.getBoolean("published")?" · Published":" · Draft"):""),17,-1);
    box(card,0xff203349);
    button(owner?"Manage slots":"See availability",()->schedule(v,owner,LocalDate.now(ist)),true);
    if(owner)button("Edit listing",()->edit(v),false);
   }
  });
 }
 void pickHours(EditText field){
  String[] days={"Mon–Sun","Mon–Fri","Sat–Sun","Mon","Tue","Wed","Thu","Fri","Sat","Sun","Specific date"};
  new AlertDialog.Builder(this).setTitle("Opening days · IST").setItems(days,(dialog,index)->{
   if(index<days.length-1){pickTimes(field,days[index]);return;}
   LocalDate today=LocalDate.now(ist);
   new DatePickerDialog(this,(picker,y,m,d)->pickTimes(field,LocalDate.of(y,m+1,d).toString()),
     today.getYear(),today.getMonthValue()-1,today.getDayOfMonth()).show();
  }).show();
 }
 void pickTimes(EditText field,String period){
  String[] parts=field.getText().toString().split(" · ");
  LocalTime[] times={LocalTime.of(7,0),LocalTime.of(22,0)};
  if(parts.length==2&&parts[1].matches("[0-2][0-9]:[0-5][0-9] – [0-2][0-9]:[0-5][0-9]")){
   try{times[0]=LocalTime.parse(parts[1].substring(0,5));times[1]=LocalTime.parse(parts[1].substring(8));}
   catch(java.time.format.DateTimeParseException ignored){}
  }
  TimePickerDialog open=new TimePickerDialog(this,(v,h,m)->{
   LocalTime start=LocalTime.of(h,m);
   TimePickerDialog close=new TimePickerDialog(this,(view,ch,cm)->{
    LocalTime end=LocalTime.of(ch,cm);
    if(!end.isAfter(start)){toast("Closing must be after opening");pickTimes(field,period);return;}
    field.setText(period+" · "+start+" – "+end);field.setError(null);
   },times[1].getHour(),times[1].getMinute(),true);
   close.setTitle("Closing time · IST");close.show();
  },times[0].getHour(),times[0].getMinute(),true);
  open.setTitle("Opening time · IST");open.show();
 }
 void edit(JSONObject v){
  screen("Venue details",true);
  text("Published details and phone number will be public. Only list venues you manage.",15,-1);
  String[] keys={"name","sport","area","address","hours","price","phone"};
  String[] labels={"Venue name","Sport","Area","Street address","Opening hours (IST)","Hourly price in ₹","Business phone · 10 digits"};
  EditText[] inputs=new EditText[keys.length];
  for(int i=0;i<keys.length;i++){
   text(labels[i],14,-1);inputs[i]=field(labels[i],i>=5?2:1);inputs[i].setText(v.optString(keys[i]));
   if(keys[i].equals("hours")){
    EditText hours=inputs[i];
    hours.setHint("Choose days or date and times");
    hours.setFocusable(false);hours.setOnClickListener(view->pickHours(hours));
   }
  }
  for(boolean publish:new boolean[]{true,false}){
   button(publish?"Save and publish":v.optBoolean("published")?"Unpublish":"Save draft",()->{
    JSONObject data=json("published",publish);
    try{
     if(v.has("id"))data.put("id",v.getString("id"));
     for(int i=0;i<keys.length;i++){
      String val=inputs[i].getText().toString().trim();
      if(val.isEmpty()||val.length()>120||val.contains("<")||val.contains(">")){inputs[i].setError("Enter 1–120 characters without angle brackets");return;}
      data.put(keys[i],val);
     }
     if(!data.getString("phone").matches("[0-9]{10}")){inputs[6].setError("Enter 10 digits");return;}
     int price=Integer.parseInt(data.getString("price"));
     if(price<1||price>100000)throw new NumberFormatException();
     data.put("price",price);
    }catch(Exception e){inputs[5].setError("Enter ₹1–100000");return;}
    api("venues","POST",data,r->directory(true));
   },publish);
  }
  button("Cancel",()->directory(true),false);
 }
 void change(JSONObject body,Runnable next){
  api(calendarPath,"POST",body,s->{toast("Updated");next.run();});
 }
 void upcoming(boolean owner){
  screen(owner?"Venue bookings":"My reservations",true);
  button(owner?"Owner dashboard":"Listed venues",()->directory(owner),false);
  watch(calendarPath+"&mode="+(owner?"owner":"mine"),s->{
   JSONArray rows=new JSONArray(s);
   if(rows.length()==0)text("No upcoming reservations.",16,-1);
   for(int i=0;i<rows.length();i++){
    JSONObject row=rows.getJSONObject(i);
    String day=row.getString("day"),id=row.getString("venue");
    int hour=row.getInt("hour");
    String label=row.getString("name")+" · "+day+" · "+hour+":00 IST";
    box(text(label+"\n₹"+row.getInt("amount")+" · Unpaid"+(owner?" · @"+row.getString("guest"):""),16,-1),0xff243047);
    if(!owner)button("Cancel reservation",()->confirm("Cancel "+label+"?",()->change(json("venue",id,"day",day,"hour",hour,"action","cancel"),()->upcoming(false))),false);
   }
  });
 }
 void schedule(JSONObject v,boolean owner,LocalDate day){
  screen(v.optString("name"),true);
  button(owner?"Owner dashboard":"Listed venues",()->directory(owner),false);
  text(v.optString("address")+" · "+v.optString("phone")+"\n"+v.optString("hours")+" · ₹"+v.optInt("price")+" / hour",16,-1);
  button(day+"   ·   Change date",()->{
   DatePickerDialog picker=new DatePickerDialog(this,(view,y,m,d)->schedule(v,owner,LocalDate.of(y,m+1,d)),day.getYear(),day.getMonthValue()-1,day.getDayOfMonth());
   picker.getDatePicker().setMinDate(System.currentTimeMillis());
   picker.getDatePicker().setMaxDate(System.currentTimeMillis()+365L*86400000);picker.show();
  },false);
  String id=v.optString("id");
  if(owner){
   text("Choose a one-hour slot to open. Booked times cannot be closed.",15,-1);
   String[] hours=new String[24];
   for(int n=0;n<24;n++)hours[n]=n+":00 IST";
   button("＋ Open an hour",()->new AlertDialog.Builder(this).setTitle("Start time · "+day).setItems(hours,(view,h)->{
    if(!day.atTime(h,0).isAfter(LocalDateTime.now(ist))){toast("Choose a future hour");return;}
    confirm("Open "+day+" at "+h+":00 IST for 60 minutes?",()->change(json("venue",id,"day",day.toString(),"hour",h,"action","open"),()->schedule(v,true,day)));
   }).show(),true);
  }
  watch(calendarPath+"&venue="+id+"&day="+day,s->{
   JSONArray rows=new JSONArray(s);
   int count=0;
   for(int i=0;i<rows.length();i++){
    JSONObject row=rows.getJSONObject(i);
    int hour=row.getInt("hour");
    if(!day.atTime(hour,0).isAfter(LocalDateTime.now(ist)))continue;
    count++;
    String time=hour+":00 IST";
    if(row.getBoolean("booked")){
     box(text(time+"   ·   "+(owner?"Booked by @"+row.optString("guest"):row.optBoolean("mine")?"Reserved by you":"Booked"),16,-1),0xff243047);
    }else{
     String label=owner?"Close "+time:"Reserve "+time+" · ₹"+v.optInt("price");
     button(label,()->confirm(label+" on "+day+"?"+(owner?"":" Your username will be shared with the owner. No online payment."),()->change(json("venue",id,"day",day.toString(),"hour",hour,"price",v.optInt("price"),"action",owner?"close":"book"),()->schedule(v,owner,day))),!owner);
    }
   }
   if(count==0)text("No upcoming slots on this date.",16,-1);
  });
 }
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
   startActivity(new android.content.Intent(android.content.Intent.ACTION_VIEW,android.net.Uri.parse("https://slotzo.in/android-login.html#"+challenge)));
  }catch(Exception e){verifier=null;toast("Open a browser to continue with Google.");}
 }
 protected void onNewIntent(android.content.Intent intent){
  super.onNewIntent(intent);
  android.net.Uri uri=intent.getData();
  if(uri==null||!"slotzo".equals(uri.getScheme())||!"signin".equals(uri.getHost())||verifier==null||busy)return;
  String code=uri.getQueryParameter("code");
  if(code==null||!code.matches("[0-9a-f]{64}"))return;
  String proof=verifier;verifier=null;
  api("session","POST",json("action","mobileCode","code",code,"verifier",proof),this::signedIn);
 }
 void signedIn(String response)throws Exception{
  verifier=null;account=new JSONObject(response).getString("account");
  savedOnly=false;home("");if(ownerLogin)directory(true);
 }
 void login(boolean create){
  verifier=null;
  screen("",false);
  hero(ownerLogin?"Your venue.":"Find your court.",ownerLogin?"Your business.":"Play your game.",6);
  text(create?"Create account":ownerLogin?"Venue owner login":"Welcome back",26,ink);
  button("Continue with Google",this::googleLogin,false);
  text("or use your username",14,muted).setGravity(Gravity.CENTER);
  EditText name=field("Username",1),pass=field("Password · 8+ characters",129);
  button(create?"Create account":"Sign in",()->{
   String user=name.getText().toString().trim().toLowerCase(Locale.ROOT);
   if(!user.matches("[a-z0-9_]{3,24}")||pass.length()<8){toast("Use 3–24 letters, numbers or underscores and a password of at least 8 characters.");return;}
   api("session","POST",json("action",create?"signup":"login","username",user,"password",pass.getText().toString()),this::signedIn);
  },true);
  button(create?"Back to sign in":"Create a new account",()->login(!create),false);
  button(ownerLogin?"Player login":"Venue owner login",()->{ownerLogin=!ownerLogin;login(false);},false);
 }
 void home(String search){
  lastSearch=search;
  screen("SlotZo.",false);
  EditText query=field("Search sports, venues or areas",1);query.setText(search);
  query.setBackground(surface(-1,28));
  query.setCompoundDrawablesWithIntrinsicBounds(android.R.drawable.ic_menu_search,0,0,0);
  query.setCompoundDrawablePadding(dp(8));
  query.getCompoundDrawables()[0].mutate().setTint(muted);
  query.setImeOptions(android.view.inputmethod.EditorInfo.IME_ACTION_SEARCH);
  query.setOnEditorActionListener((v,action,event)->{home(v.getText().toString().trim());return true;});
  if(!savedOnly){
   hero("Find your court.","Play your game.",6);
   button("Explore owner-listed venues   →",()->directory(false),true);
  }
  if(savedOnly||!search.isEmpty())button("Clear filters",()->{savedOnly=false;home("");},false);
  text("Games by sport",21,ink);
  HorizontalScrollView rail=new HorizontalScrollView(this);rail.setHorizontalScrollBarEnabled(false);
  LinearLayout row=new LinearLayout(this);rail.addView(row);
  int[] icons={R.drawable.badminton,R.drawable.soccer_ball,R.drawable.cricket_game,R.drawable.tennis,R.drawable.basketball,R.drawable.goggles,R.drawable.volleyball,R.drawable.ping_pong};
  for(int i=0;i<icons.length;i++){
   String sport=sports[i];
   LinearLayout tile=new LinearLayout(this);tile.setGravity(Gravity.CENTER);tile.setOrientation(1);
   tile.setBackground(surface(search.equals(sport)?0xffe5fac3:-1,18));
   ImageView image=new ImageView(this);image.setImageResource(icons[i]);tile.addView(image,dp(43),dp(43));
   tile.addView(label(sport,12,ink,true));
   tile.setOnClickListener(v->{if(!busy)home(search.equals(sport)?"":sport);});
   LinearLayout.LayoutParams layout=new LinearLayout.LayoutParams(dp(94),dp(85));layout.rightMargin=dp(9);row.addView(tile,layout);
  }
  add(rail,-2);
  LinearLayout heading=new LinearLayout(this);heading.setGravity(Gravity.CENTER_VERTICAL);
  heading.addView(label(savedOnly?"Saved venues":"Demo venues",21,ink,true),new LinearLayout.LayoutParams(0,-2,1));
  TextView saved=label(savedOnly?"Show all":"♡  Saved",15,0xff275ca5,true);
  saved.setGravity(Gravity.CENTER);saved.setOnClickListener(v->{if(!busy){savedOnly=!savedOnly;home("");}});
  heading.addView(saved,dp(90),dp(44));add(heading,-2);
  List<View> cards=new ArrayList<>();
  List<String> keywords=new ArrayList<>();
  for(int i=0;i<names.length;i++){
   final int id=i;
   boolean liked=favorites().getBoolean(""+i,false);
   if(savedOnly&&!liked)continue;
   keywords.add((names[i]+" "+sports[i]+" "+areas[i]).toLowerCase(Locale.ROOT));
   LinearLayout card=new LinearLayout(this);card.setOrientation(1);card.setBackground(surface(-1,21));card.setClipToOutline(true);card.setElevation(dp(2));
   FrameLayout cover=new FrameLayout(this);cover.setBackgroundColor(ink);
   if(photos[i]!=0)cover.addView(picture(photos[i]),-1,-1);
   else{
    TextView tag=label("PAINTBALL",14,lime,true);tag.setGravity(Gravity.CENTER_VERTICAL);tag.setPadding(dp(16),0,0,0);cover.addView(tag);
   }
   TextView heart=label(liked?"♥":"♡",23,liked?lime:-1,true);heart.setGravity(Gravity.CENTER);
   heart.setContentDescription(liked?"Remove from saved":"Save venue");heart.setBackground(surface(0xaa101829,24));
   FrameLayout.LayoutParams hp=new FrameLayout.LayoutParams(dp(44),dp(44),Gravity.TOP|Gravity.END);hp.setMargins(0,dp(10),dp(10),0);cover.addView(heart,hp);
   heart.setOnClickListener(v->{
    boolean next=!favorites().getBoolean(""+id,false);
    favorites().edit().putBoolean(""+id,next).apply();
    heart.setText(next?"♥":"♡");heart.setTextColor(next?lime:-1);heart.setContentDescription(next?"Remove from saved":"Save venue");
    if(savedOnly)home(search);
   });
   card.addView(cover,-1,dp(photos[i]==0?64:155));
   LinearLayout info=new LinearLayout(this);info.setOrientation(1);info.setPadding(dp(16),dp(14),dp(16),dp(16));
   info.addView(label(names[i],19,ink,true));info.addView(label(areas[i]+"   ·   "+sports[i],14,muted,false));
   LinearLayout footer=new LinearLayout(this);footer.setPadding(0,dp(12),0,0);footer.setGravity(Gravity.CENTER_VERTICAL);
   footer.addView(label("₹"+cost[i]+" / hr",15,ink,true),new LinearLayout.LayoutParams(0,-2,1));
   TextView view=label("View slots  →",13,ink,true);view.setBackground(surface(0xffe5fac3,18));view.setPadding(dp(14),dp(8),dp(14),dp(8));
   footer.addView(view);info.addView(footer);card.addView(info);
   card.setOnClickListener(v->{if(!busy)slots(id,LocalDate.now(ist));});add(card,-2);
   cards.add(card);
  }
  TextView empty=text(savedOnly?"No matches. Tap a heart to save a venue.":"Try another area or sport.",16,muted);
  android.text.TextWatcher filter=new android.text.TextWatcher(){
   public void beforeTextChanged(CharSequence s,int start,int count,int after){}
   public void onTextChanged(CharSequence s,int start,int before,int count){}
   public void afterTextChanged(android.text.Editable s){
    lastSearch=s.toString().trim();
    boolean any=false;
    for(int k=0;k<cards.size();k++){
     boolean match=keywords.get(k).contains(lastSearch.toLowerCase(Locale.ROOT));
     cards.get(k).setVisibility(match?View.VISIBLE:View.GONE);any|=match;
    }
    empty.setVisibility(any?View.GONE:View.VISIBLE);
    if(!savedOnly){
     ViewGroup parent=(ViewGroup)query.getParent();
     parent.getChildAt(1).setVisibility(lastSearch.isEmpty()?View.VISIBLE:View.GONE);
    }
   }
  };
  query.addTextChangedListener(filter);filter.afterTextChanged(query.getText());
  button("Demo bookings",this::bookings,false);
 }
 void settings(){
  screen("My account",true);
  button("Check for updates",()->checkUpdate(true),false);
  button("Manage my venues",()->directory(true),false);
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
  api(path,method,body,success,false);
 }
 void api(String path,String method,JSONObject body,Result success,boolean quiet){
  if(busy)return;
  busy=!quiet;
  ProgressBar progress=new ProgressBar(this);
  FrameLayout.LayoutParams params=new FrameLayout.LayoutParams(dp(52),dp(52),Gravity.CENTER);
  if(!quiet)addContentView(progress,params);
  final LinearLayout source=page;
  final Object token=new Object();
  active=token;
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
    runOnUiThread(()->{if(!isDestroyed()&&page==source&&active==token)try{busy=false;success.accept(buffer.toString());}catch(Exception e){toast("Could not load data.");}});
   }catch(Exception e){runOnUiThread(()->toast("Connection failed. Check your network and My bookings."));}
   finally{
    if(c!=null)c.disconnect();
    runOnUiThread(()->{if(active==token)busy=false;if(progress.getParent() instanceof ViewGroup)((ViewGroup)progress.getParent()).removeView(progress);});
   }
  });
 }
}
