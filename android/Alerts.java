package in.slotzo.mobile;
import android.app.*;
import android.app.job.*;
import android.content.*;
import android.os.Build;
import android.webkit.CookieManager;
import org.json.*;
import java.io.*;
import java.net.*;
import java.util.*;

public class Alerts extends JobService {
 static final int PERIODIC=345, NOW=346;
 static final String GAME="community", IDEAS="play_ideas";
 static final String[] ideas={
  "Your group chat has enough polls. Pick a court and a time. 🏸",
  "One hour. Two teams. Zero unread work emails. Find a turf.",
  "That rematch isn’t going to book itself. 👀",
  "Trade the scroll for a goal. ⚽ Check football slots.",
  "Got a doubles partner? Give the other two a reason to show up.",
  "The couch can wait. See where you can play this week.",
  "Make the next catch-up a match. Pick a venue together.",
  "Less ‘we should play’. More ‘see you at 7’. Explore slots.",
  "Best of three? Find a court and settle it properly.",
  "Give your favourite racket a day out. 🏸",
  "New sport, first try. Browse venues for something different.",
  "Your next highlight could start with one booking. 🏏",
  "A little friendly rivalry goes a long way. Book a game.",
  "Swap one coffee plan for a court date this week.",
  "Bring the squad. Leave the excuses. Find a turf.",
  "The first point is picking a time. Check available slots.",
  "A quick game beats another ‘maybe next week’.",
  "Plan a screen break with a scoreboard. 🏆",
  "Who’s keeping score? Pick a venue and call your crew.",
  "Make playtime a standing plan. Find your next slot."
 };
 static File file(Context c){return new File(c.getFilesDir(),"alerts.json");}
 static synchronized JSONObject read(Context c){
  try(BufferedReader r=new BufferedReader(new FileReader(file(c)))){return new JSONObject(r.readLine());}
  catch(Exception ignored){return new JSONObject();}
 }
 static synchronized void save(Context c,JSONObject s){
  try(FileWriter w=new FileWriter(file(c))){w.write(s.toString());}
  catch(IOException ignored){}
 }
 static void configure(Main a,String account){
  if(account==null||account.isEmpty())return;
  JSONObject s=read(a);
  boolean same=account.equals(s.optString("account"));
  boolean[] enabled={same&&s.optBoolean(GAME),same&&s.optBoolean(IDEAS)};
  new AlertDialog.Builder(a).setTitle("Android notifications")
   .setMultiChoiceItems(new String[]{"Community game updates","Booking ideas · up to twice a week"},enabled,(d,i,v)->enabled[i]=v)
   .setNegativeButton("Cancel",null).setPositiveButton("Save",(d,i)->{
    try{
     JSONObject settings=read(a);
     settings.put("account",account);
     if(!same||!settings.optBoolean(GAME))settings.put("since",System.currentTimeMillis());
     if(!same||!settings.optBoolean(IDEAS))settings.put("opted",System.currentTimeMillis());
     save(a,settings.put(GAME,enabled[0]).put(IDEAS,enabled[1]));
     JobScheduler jobs=a.getSystemService(JobScheduler.class);
     NotificationManager nm=a.getSystemService(NotificationManager.class);
     if(!enabled[0])nm.cancel(1);
     if(!enabled[1])nm.cancel(2);
     if(!enabled[0]&&!enabled[1]){jobs.cancel(PERIODIC);jobs.cancel(NOW);return;}
     nm.createNotificationChannel(new NotificationChannel(GAME,"Community games",NotificationManager.IMPORTANCE_HIGH));
     nm.createNotificationChannel(new NotificationChannel(IDEAS,"Booking ideas",NotificationManager.IMPORTANCE_DEFAULT));
     jobs.schedule(job(a,PERIODIC).setPeriodic(30*60000L).setPersisted(true).build());
     if(Build.VERSION.SDK_INT>=33&&!nm.areNotificationsEnabled())a.requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},85);
     else if(!nm.areNotificationsEnabled())systemSettings(a);
     else refresh(a);
    }catch(Exception e){a.toast("Could not save notifications. Please try again.");}
   }).show();
 }
 static void systemSettings(Main a){
  a.startActivity(new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(android.provider.Settings.EXTRA_APP_PACKAGE,a.getPackageName()));
 }
 static JobInfo.Builder job(Context c,int id){
  return new JobInfo.Builder(id,new ComponentName(c,Alerts.class)).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY);
 }
 public static void refresh(Context c){
  JSONObject s=read(c);
  if(s.optBoolean(GAME)||s.optBoolean(IDEAS))
   c.getSystemService(JobScheduler.class).schedule(job(c,NOW).setOverrideDeadline(0).build());
 }
 public static synchronized void token(Context c,String value)throws JSONException{
  save(c,read(c).put("token",value));refresh(c);
 }
 public boolean onStartJob(JobParameters p){
  new Thread(()->{
   try{sync();}catch(Exception ignored){}finally{jobFinished(p,false);}
  }).start();return true;
 }
 public boolean onStopJob(JobParameters p){return false;}
 void sync()throws Exception{
  if(!getSystemService(NotificationManager.class).areNotificationsEnabled())return;
  String cookies=CookieManager.getInstance().getCookie(Main.SITE+"/");
  if(cookies==null)return;
  JSONObject settings=read(this);
  if(!settings.optBoolean(GAME)&&!settings.optBoolean(IDEAS))return;
  JSONObject body=new JSONObject().put("account",settings.optString("account")).put("since",settings.optLong("since",System.currentTimeMillis()));
  if(settings.optBoolean(GAME))body.put("token",settings.optString("token"));
  HttpURLConnection conn=(HttpURLConnection)new URL(Main.SITE+"/api/alerts").openConnection();
  conn.setInstanceFollowRedirects(false);conn.setConnectTimeout(7000);conn.setReadTimeout(10000);
  conn.setRequestProperty("Cookie",cookies);conn.setRequestProperty("X-SlotZo-Alerts","1");
  conn.setRequestProperty("Content-Type","application/json");conn.setDoOutput(true);
  try{
   try(OutputStream out=conn.getOutputStream()){out.write(body.toString().getBytes("UTF-8"));}
   if(conn.getResponseCode()!=200)return;
   try(Scanner input=new Scanner(conn.getInputStream(),"UTF-8")){
    JSONObject result=new JSONObject(input.useDelimiter("\\A").next());
    if(cookies.equals(CookieManager.getInstance().getCookie(Main.SITE+"/")))deliver(result);
   }
  }finally{conn.disconnect();}
 }
 void deliver(JSONObject result)throws Exception{
  synchronized(Alerts.class){
   JSONObject s=read(this);
   long now=result.getLong("cursor");
   if(!result.getString("account").equals(s.optString("account"))||now<=s.optLong("lastSync"))return;
   JSONArray list=result.getJSONArray("messages");
   if(s.optBoolean(GAME)&&list.length()>0&&!s.optString("last").equals(list.getJSONObject(0).getString("id"))){
    show(GAME,1,"SlotZo · Community",list.getJSONObject(0).getString("message"));
    s.put("last",list.getJSONObject(0).getString("id"));
   }
   Calendar local=Calendar.getInstance(TimeZone.getTimeZone("Asia/Kolkata"));
   local.setTimeInMillis(now);
   int hour=local.get(Calendar.HOUR_OF_DAY);
   if(s.optBoolean(IDEAS)&&!result.getBoolean("booked")&&hour>=16&&hour<20&&
     now-s.optLong("opted")>=86400000L&&now-s.optLong("promo")>=4*86400000L){
    int n=new Random().nextInt(s.has("idea")?ideas.length-1:ideas.length);
    if(n>=s.optInt("idea",ideas.length))n++;
    show(IDEAS,2,"SlotZo · Time to play?",ideas[n]);
    s.put("idea",n).put("promo",now);
   }
   save(this,s.put("lastSync",now).put("since",now));
  }
 }
 void show(String channel,int id,String title,String text){
  Intent open=new Intent(this,Main.class).putExtra("openTab",id==1?7:0);
  PendingIntent tap=PendingIntent.getActivity(this,id,open,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
  getSystemService(NotificationManager.class).notify(id,new Notification.Builder(this,channel)
   .setSmallIcon(android.R.drawable.ic_dialog_info).setColor(0xff84c900).setContentTitle(title)
   .setContentText(text).setStyle(new Notification.BigTextStyle().bigText(text))
   .setVisibility(Notification.VISIBILITY_PRIVATE).setAutoCancel(true).setContentIntent(tap).build());
 }
}
