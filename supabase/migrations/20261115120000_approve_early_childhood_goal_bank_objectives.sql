-- Add clinically approved early-childhood goal text and paired objectives per profession.
ALTER TABLE public.goal_bank
  ADD COLUMN IF NOT EXISTS goal_he TEXT,
  ADD COLUMN IF NOT EXISTS category_he TEXT,
  ADD COLUMN IF NOT EXISTS short_term_objectives JSONB NOT NULL DEFAULT '[]'::jsonb;

DO $migration$
DECLARE
  approved_rows JSONB := $approved_data$[{"profession_key":"special_ed","profession_label":"מחנך","category":"cognitive","category_he":"ארגון ותכנון","base_goal":"שיפור יכולות ארגון ותכנון","goal_he":"ארגון חומרים ותכנון רצף פעילות בגן","target_age_min":6,"target_age_max":6,"short_term_objectives":[{"objective":"יאסוף שני פריטים הדרושים לפעילות יצירה או משחק לפי כרטיס תמונות, ויחזיר אותם למקום בסיום.","success_indicator":"ב־4 מתוך 5 פעילויות בגן, יאסוף שני פריטים ויחזיר אותם לסל המסומן לפי כרטיס תמונות, עם עד רמז מילולי אחד, עד הערכת אמצע שנה (ינואר 2027)."},{"objective":"יבצע רצף של שני שלבים בשגרת הגן בעזרת רצף תמונות.","success_indicator":"ב־4 מתוך 5 הזדמנויות בשגרת הגן, יבצע שני שלבים לפי רצף תמונות עם עד רמז חזותי אחד, עד הערכת אמצע שנה (ינואר 2027)."}]},{"profession_key":"special_ed","profession_label":"מחנך","category":"cognitive","category_he":"קשב והתמדה בפעילות","base_goal":"שיפור קשב וריכוז במשימות לימודיות","goal_he":"קשב והתמדה בפעילות מובנית בגן","target_age_min":5,"target_age_max":6,"short_term_objectives":[{"objective":"ישתתף בפעילות משחק או יצירה מובנית במשך חמש דקות, עם הפסקת תנועה מתוכננת לפי הצורך.","success_indicator":"ב־4 מתוך 5 פעילויות בגן, יישאר בפעילות במשך חמש דקות או עד השלמת שלב אחד, עם עד רמז חזותי אחד, עד הערכת אמצע שנה (ינואר 2027)."},{"objective":"יחזור לפעילות לאחר הפסקת תנועה קצרה בעזרת סימן חזותי קבוע.","success_indicator":"ב־4 מתוך 5 חזרות מפעילות תנועה, יחזור למקום הפעילות בתוך שתי דקות ויבצע שלב אחד, עד הערכת אמצע שנה (ינואר 2027)."}]},{"profession_key":"special_ed","profession_label":"מחנך","category":"motor_fine","category_he":"דיוק בתנועות יד ויצירה","base_goal":"דיוק בכתיבה וציור","goal_he":"דיוק בתנועות יד במהלך פעילויות יצירה","target_age_min":5,"target_age_max":6,"short_term_objectives":[{"objective":"ישתמש בצבע או בטוש עבה ליצירת קווים וצורות בתוך שטח מסומן ורחב.","success_indicator":"ב־3 מתוך 4 פעילויות יצירה, ייצור שלושה קווים או צורות בתוך השטח המסומן, עם עד הדגמה אחת, עד הערכת אמצע שנה (ינואר 2027)."},{"objective":"יתאים את תנועת היד למסלול קצר בפעילות ציור או הדבקה.","success_indicator":"ב־3 מתוך 4 פעילויות יצירה, ישלים מסלול קצר או ידביק שלושה פריטים באזור המסומן, עם עד רמז חזותי אחד, עד הערכת אמצע שנה (ינואר 2027)."}]},{"profession_key":"special_ed","profession_label":"מחנך","category":"social","category_he":"התמודדות רגשית במשחק קבוצתי","base_goal":"התמודדות רגשית בקבוצת עמיתים","goal_he":"ביטוי רגשי והשתתפות במשחק עם ילדים אחרים","target_age_min":5,"target_age_max":6,"short_term_objectives":[{"objective":"יזהה רגש בסיסי אצל עצמו או אצל ילד אחר באמצעות מילה, תמונה או מחווה.","success_indicator":"ב־4 מתוך 5 הזדמנויות במשחק קבוצתי, יבחר תמונה או יביע מילה המתארת רגש מתאים למצב, עם עד רמז אחד, עד הערכת אמצע שנה (ינואר 2027)."},{"objective":"יביע תסכול או יבקש עזרה במהלך משחק משותף במילה, במחווה או באמצעי תקשורת מותאם.","success_indicator":"ב־3 מתוך 4 מצבי קושי במשחק, יביע תסכול או יבקש עזרה בדרך מוסכמת לפני חזרה לפעילות, עם תיווך מבוגר לפי הצורך, עד הערכת אמצע שנה (ינואר 2027)."}]},{"profession_key":"speech_language_pathologist","profession_label":"קלינאית תקשורת","category":"cognitive","category_he":"אוצר מילים והבעה","base_goal":"שיפור אוצר מילים וביטוי מילולי","goal_he":"הרחבת אוצר מילים והבעה בשגרות הגן","target_age_min":3,"target_age_max":6,"short_term_objectives":[{"objective":"ישיים או יצביע על חפצים מוכרים המשמשים במשחק, בארוחה ובהתארגנות.","success_indicator":"ב־4 מתוך 5 הזדמנויות בשגרות הגן, ישיים או יבחר נכון ארבעה מתוך חמישה חפצים מוכרים, במילה או באמצעי תקשורת מותאם, עד הערכת אמצע שנה (ינואר 2027)."},{"objective":"ישלב שתי מילים או מילה ומחווה כדי לבקש, לבחור או לתאר פעולה מוכרת.","success_indicator":"ב־4 מתוך 5 הזדמנויות תקשורת במשחק או בארוחה, יביע בקשה או תיאור בשתי יחידות משמעות, עם עד רמז אחד, עד הערכת אמצע שנה (ינואר 2027)."}]},{"profession_key":"speech_language_pathologist","profession_label":"קלינאית תקשורת","category":"cognitive","category_he":"הבנת שפה והוראות","base_goal":"שיפור הבנת שפה מורכבת","goal_he":"הבנת הוראות וסיפורים בשגרת הגן","target_age_min":3,"target_age_max":6,"short_term_objectives":[{"objective":"יבצע הוראה הקשורה לשני שלבים בתוך משחק או שגרת התארגנות.","success_indicator":"ב־4 מתוך 5 הזדמנויות במשחק או בשגרה, יבצע שני שלבים קשורים לפי הוראה אחת, עם עד חזרה אחת על ההוראה, עד הערכת אמצע שנה (ינואר 2027)."},{"objective":"יענה על שאלת מה, מי או איפה בעקבות סיפור קצר או אירוע שהתרחש בגן.","success_indicator":"ב־3 מתוך 4 שיחות על סיפור או אירוע, יענה באופן מותאם על שתי שאלות פשוטות, במילה, במשפט או באמצעי תקשורת מותאם, עד הערכת אמצע שנה (ינואר 2027)."}]},{"profession_key":"speech_language_pathologist","profession_label":"קלינאית תקשורת","category":"sensory","category_he":"השתתפות ותקשורת בזמן ארוחה","base_goal":"התמודדות עם קשיים בדיבור באוכל","goal_he":"תקשורת והשתתפות מותאמת בזמן ארוחה","target_age_min":3,"target_age_max":6,"short_term_objectives":[{"objective":"יביע רצון, סירוב או צורך בהפסקה בזמן ארוחה במילה, במחווה או באמצעי תקשורת מותאם.","success_indicator":"ב־4 מתוך 5 הזדמנויות בארוחה, יביע באופן מובן אחת מהאפשרויות עוד, די או הפסקה, ללא דרישה לטעום מזון, עד הערכת אמצע שנה (ינואר 2027)."},{"objective":"ישתתף בהיכרות הדרגתית עם מרקם מזון שאושר מראש, ויבחר בעצמו שלב חשיפה מתאים.","success_indicator":"ב־3 מתוך 4 מפגשי היכרות, יבחר מרצונו שלב אחד מתוך התבוננות, הרחה, מגע או טעימה, ללא כפייה ובהתאם לתוכנית איש המקצוע, עד הערכת אמצע שנה (ינואר 2027)."}]},{"profession_key":"speech_language_pathologist","profession_label":"קלינאית תקשורת","category":"social","category_he":"תקשורת חברתית ושיח","base_goal":"שיפור תקשורת חברתית ושיח","goal_he":"יוזמה והדדיות בתקשורת עם ילדים ומבוגרים","target_age_min":3,"target_age_max":6,"short_term_objectives":[{"objective":"ייזום פנייה לילד או למבוגר בזמן משחק באמצעות מילה, מחווה או אמצעי תקשורת מותאם.","success_indicator":"ב־4 מתוך 5 הזדמנויות במשחק, ייזום פנייה אחת הקשורה לפעילות, עם עד רמז חזותי אחד, עד הערכת אמצע שנה (ינואר 2027)."},{"objective":"ישתתף בשלושה תורות רצופים במשחק משותף, תוך מתן תגובה או פנייה המתאימה לתור.","success_indicator":"ב־3 מתוך 4 משחקים משותפים, ישתתף בשלושה תורות בעזרת תיווך מותאם או באופן עצמאי, עד הערכת אמצע שנה (ינואר 2027)."}]},{"profession_key":"occupational_therapist","profession_label":"ריפוי בעיסוק","category":"adl","category_he":"עצמאות בלבוש ובהתארגנות","base_goal":"עצמאות בהלבשה והסרת בגדים","goal_he":"השתתפות עצמאית בשלבי לבוש והתארגנות","target_age_min":3,"target_age_max":6,"short_term_objectives":[{"objective":"יפשוט או ילבש פריט לבוש אחד המותאם ליכולתו, בעזרת רצף תמונות לפי הצורך.","success_indicator":"ב־3 מתוך 4 שגרות לבוש, ישלים פעולה אחת של לבישה או הפשטה עם עד סיוע פיזי קל שנקבע מראש, עד הערכת אמצע שנה (ינואר 2027)."},{"objective":"ישלים שני שלבים בשגרת לבוש או שטיפת ידיים לפי רצף חזותי.","success_indicator":"ב־4 מתוך 5 שגרות התארגנות, יבצע שני שלבים לפי רצף התמונות עם עד רמז מילולי אחד, עד הערכת אמצע שנה (ינואר 2027)."}]},{"profession_key":"occupational_therapist","profession_label":"ריפוי בעיסוק","category":"motor_fine","category_he":"כוח ותפעול אצבעות","base_goal":"חיזוק שרירי כף היד והאצבעות","goal_he":"חיזוק ותיאום תנועות כף היד במשחק","target_age_min":3,"target_age_max":6,"short_term_objectives":[{"objective":"ילוש, יגלגל או ילחץ חומר משחק בעזרת שתי הידיים ובתנועות אצבעות מגוונות.","success_indicator":"ב־3 מתוך 4 פעילויות משחק בחומר, יבצע חמש פעולות של לחיצה או גלגול במשך שתי דקות, עם התאמת חומר לפי הצורך, עד הערכת אמצע שנה (ינואר 2027)."},{"objective":"יעביר פריטים גדולים ובטוחים מכלי לכלי בעזרת אחיזה ושחרור מכוונים.","success_indicator":"ב־4 מתוך 5 פעילויות שולחן, יעביר חמישה פריטים גדולים ובטוחים מכלי לכלי, עם עד הדגמה אחת ובהשגחה מותאמת גיל, עד הערכת אמצע שנה (ינואר 2027)."}]},{"profession_key":"occupational_therapist","profession_label":"ריפוי בעיסוק","category":"motor_fine","category_he":"אחיזה ודיוק בפעילויות ידיים","base_goal":"שיפור אחיזת עיפרון ודיוק בתנועות יד","goal_he":"אחיזה תפקודית ודיוק בפעילויות יצירה","target_age_min":3,"target_age_max":6,"short_term_objectives":[{"objective":"יאחז בצבע עבה או בכלי יצירה מותאם באופן נוח וייצר קווים או סימנים מכוונים.","success_indicator":"ב־3 מתוך 4 פעילויות יצירה, ייצור חמישה סימנים מכוונים בעזרת אחיזה מותאמת, עם התאמת כלי לפי הצורך, עד הערכת אמצע שנה (ינואר 2027)."},{"objective":"ישתמש במספריים מותאמים ובטיחותיים לגיל, בהשגחת מבוגר, לחיתוך מסלול קצר.","success_indicator":"ב־3 מתוך 4 פעילויות יצירה ובהשגחת מבוגר, יפתח ויסגור מספריים מותאמים לאורך מסלול קצר, עם סיוע שנקבע מראש, עד הערכת אמצע שנה (ינואר 2027)."}]},{"profession_key":"occupational_therapist","profession_label":"ריפוי בעיסוק","category":"motor_gross","category_he":"שיווי משקל ותנועה","base_goal":"שיפור שיווי משקל ותנועה במרחב","goal_he":"תכנון תנועה ושמירה על יציבות במשחק","target_age_min":3,"target_age_max":6,"short_term_objectives":[{"objective":"ילך לאורך מסלול רחב המסומן על הרצפה ויעצור בנקודת יעד.","success_indicator":"ב־3 מתוך 4 מסלולי משחק בטוחים, ילך לאורך המסלול ויעצור בשתי נקודות יעד, עם תמיכה שנקבעה לפי הערכה מקצועית, עד הערכת אמצע שנה (ינואר 2027)."},{"objective":"יעלה או ירד במדרגות מותאמות תוך שימוש בתמיכה שנקבעה לפי הערכת איש המקצוע.","success_indicator":"ב־3 מתוך 4 הזדמנויות מתורגלות ובטוחות, ישלים את מספר המדרגות שנקבע מראש עם המעקה או התמיכה שהותאמו לו, עד הערכת אמצע שנה (ינואר 2027)."}]},{"profession_key":"occupational_therapist","profession_label":"ריפוי בעיסוק","category":"sensory","category_he":"השתתפות מותאמת בחוויות חושיות","base_goal":"התמודדות עם גירויים חושיים ביומיום","goal_he":"בחירה והשתתפות הדרגתית בפעילויות חושיות","target_age_min":3,"target_age_max":6,"short_term_objectives":[{"objective":"יבחר אם להתקרב לחומר חושי מוכר באמצעות הסתכלות, מגע או שימוש בכלי עזר.","success_indicator":"ב־3 מתוך 4 פעילויות חושיות, יבחר שלב השתתפות אחד ויישאר בו עד שתי דקות, ללא כפייה ובהתאם לתוכנית האישית, עד הערכת אמצע שנה (ינואר 2027)."},{"objective":"יסמן צורך בהפחתת גירוי או בהפסקה באמצעי תקשורת מוסכם.","success_indicator":"ב־4 מתוך 5 הזדמנויות שבהן הגירוי מאתגר, יסמן הפסקה או יבקש התאמה לפני עזיבת הפעילות, עם תיווך לפי הצורך, עד הערכת אמצע שנה (ינואר 2027)."}]},{"profession_key":"occupational_therapist","profession_label":"ריפוי בעיסוק","category":"social","category_he":"השתתפות ושיתוף פעולה במשחק","base_goal":"שיתוף פעולה בקבוצה ותקשורת עם עמיתים","goal_he":"השתתפות בתורות ובפעילות משותפת","target_age_min":3,"target_age_max":6,"short_term_objectives":[{"objective":"ישתתף במשחק משותף עם ילד נוסף במשך שלוש דקות, בהתאם לעניין ולבחירתו.","success_indicator":"ב־3 מתוך 4 הזדמנויות למשחק משותף, ישתתף במשך שלוש דקות או בשלושה תורות, עם תיווך מותאם לפי הצורך, עד הערכת אמצע שנה (ינואר 2027)."},{"objective":"יבקש תור או עזרה ויגיב לפנייה של ילד אחר במילה, במחווה או באמצעי תקשורת מותאם.","success_indicator":"ב־4 מתוך 5 הזדמנויות במשחק, יביע בקשת תור או תגובה אחת המתאימה למצב, עם עד רמז חזותי אחד, עד הערכת אמצע שנה (ינואר 2027)."}]},{"profession_key":"physical_therapist","profession_label":"פיזיותרפיה","category":"חיזוק ליבה, חגורת כתפיים ויציבה בישיבה","category_he":"כוח גו ויציבה בפעילות","base_goal":"חיזוק זוקפי הגו וחגורת הכתפיים במנח שכיבה על הבטן (Prone Extension)","goal_he":"הפעלת שרירי הגו והכתפיים במהלך משחק על הבטן","target_age_min":4,"target_age_max":6,"short_term_objectives":[{"objective":"בזמן משחק על משטח מותאם ובטוח, ירים את הראש והחזה כדי להגיע לצעצוע קרוב.","success_indicator":"ב־3 מתוך 4 פעילויות משחק על משטח בטוח, ירים ראש וחזה ויגיע לצעצוע למשך חמש שניות, לפי התאמה והנחיית פיזיותרפיסט/ית, עד הערכת אמצע שנה (ינואר 2027)."},{"objective":"יעביר משקל בין הידיים בזמן הושטת יד לצעצוע במנח שנקבע כמתאים עבורו.","success_indicator":"ב־3 מתוך 4 פעילויות משחק, יושיט יד לשני צדדים תוך שמירה על מנח יציב במשך שלוש חזרות, עם תמיכה שהותאמה מראש, עד הערכת אמצע שנה (ינואר 2027)."}]},{"profession_key":"physical_therapist","profession_label":"פיזיותרפיה","category":"חיזוק ליבה, חגורת כתפיים ויציבה בישיבה","category_he":"נשיאת משקל ויציבות","base_goal":"ייצוב מפרקי הליבה והגפיים באמצעות נשיאת משקל דינמית","goal_he":"נשיאת משקל מבוקרת במהלך משחק ותנועה","target_age_min":4,"target_age_max":6,"short_term_objectives":[{"objective":"יישען על הידיים או הרגליים במנח משחק שנקבע כבטוח ויעביר משקל לעבר צעצוע.","success_indicator":"ב־3 מתוך 4 פעילויות מותאמות, ישמור על נשיאת משקל במשך חמש שניות ויגיע לצעצוע פעם אחת, בהתאם לתמיכה שנקבעה, עד הערכת אמצע שנה (ינואר 2027)."},{"objective":"יעבור בין שני מנחים מוכרים במהלך משחק, תוך שמירה על יציבות לפי יכולתו.","success_indicator":"ב־3 מתוך 4 רצפי משחק, יעבור בין שני מנחים שנקבעו מראש עם התמיכה המתאימה וללא אובדן יציבות, עד הערכת אמצע שנה (ינואר 2027)."}]},{"profession_key":"physical_therapist","profession_label":"פיזיותרפיה","category":"ניידות, יציבות ומדרגות במרחב בית הספר","category_he":"ניידות במדרגות","base_goal":"מעבר מעלייה בצעד רודף לעלייה לסירוגין, תוך הפחתה הדרגתית של תמיכת המעקה רק לפי היכולת והערכת הבטיחות","goal_he":"עלייה וירידה בטוחות במדרגות המותאמות לילד","target_age_min":4,"target_age_max":6,"short_term_objectives":[{"objective":"יעלה או ירד במדרגות שנבדקו כבטוחות, תוך שימוש במעקה ובתמיכה שנקבעה בתוכנית האישית.","success_indicator":"ב־3 מתוך 4 הזדמנויות מתורגלות, ישלים את מספר המדרגות שנקבע מראש בצעד מתאים ליכולתו, עם תמיכה ומעקה כפי שהוגדרו, עד הערכת אמצע שנה (ינואר 2027)."},{"objective":"יתרגל מעבר הדרגתי מצעד אחר צעד לצעד לסירוגין רק לאחר אישור והערכת בטיחות של הפיזיותרפיסט/ית.","success_indicator":"ב־3 מתוך 4 הזדמנויות מתורגלות, יבצע את דפוס הצעד שנקבע עבורו ברצף של ארבע מדרגות, רק עם רמת התמיכה שאושרה, עד הערכת אמצע שנה (ינואר 2027)."}]},{"profession_key":"physical_therapist","profession_label":"פיזיותרפיה","category":"ניידות, יציבות ומדרגות במרחב בית הספר","category_he":"תגובות שיווי משקל","base_goal":"שיפור תגובות שיווי משקל והגנה בעת הפרעה ליציבה","goal_he":"שמירה על שיווי משקל במשחקי הושטת יד ותנועה","target_age_min":4,"target_age_max":6,"short_term_objectives":[{"objective":"יגיע לצעצוע המונח לצד הגוף במנח יציב ובמרחב בטוח, עם תמיכה לפי הצורך.","success_indicator":"ב־3 מתוך 4 פעילויות הושטת יד בטוחות, יגיע לשני צעצועים בצדדים שונים וישוב למנח יציב, עם תמיכה שהותאמה מראש, עד הערכת אמצע שנה (ינואר 2027)."},{"objective":"יעצור ויתארגן מחדש בנקודת עצירה במסלול תנועה רחב ומוכר.","success_indicator":"ב־3 מתוך 4 מסלולי תנועה מותאמים, יעצור בשתי נקודות וימשיך לאחר התארגנות, תוך שמירה על יציבות ובהשגחה מתאימה, עד הערכת אמצע שנה (ינואר 2027)."}]},{"profession_key":"emotional_therapist","profession_label":"טיפול רגשי","category":"דימוי עצמי, ביטחון והתמודדות עם פחד מכישלון","category_he":"ביטחון והתנסות ללא שיפוט","base_goal":"חוויית עשייה שאין בה 'נכון או לא נכון' לשחרור צורך בשליטה וביקורת","goal_he":"התנסות חופשית בפעילות יצירה או משחק ללא שיפוט","target_age_min":4,"target_age_max":6,"short_term_objectives":[{"objective":"יבחר חומר או משחק מתוך שתי אפשרויות ויתנסה בו בדרך שבחר.","success_indicator":"ב־3 מתוך 4 פעילויות יצירה או משחק, יבחר אפשרות אחת ויתנסה בה במשך חמש דקות, ללא דרישה לתוצר מסוים, עד הערכת אמצע שנה (ינואר 2027)."},{"objective":"ינסה דרך נוספת לפתרון במהלך פעילות פתוחה כאשר הדרך הראשונה אינה מצליחה.","success_indicator":"ב־3 מתוך 4 הזדמנויות, יבחר ניסיון נוסף או יבקש עזרה לאחר קושי, עם עידוד לא שיפוטי אחד, עד הערכת אמצע שנה (ינואר 2027)."}]},{"profession_key":"emotional_therapist","profession_label":"טיפול רגשי","category":"דימוי עצמי, ביטחון והתמודדות עם פחד מכישלון","category_he":"מסוגלות וזיהוי חוזקות","base_goal":"חיזוק תחושת המסוגלות (Self-Efficacy) ועגינת נקודות חוזק","goal_he":"זיהוי חוזקות והתנסות במשימה מותאמת","target_age_min":6,"target_age_max":6,"short_term_objectives":[{"objective":"יבחר תמונה, מילה או דוגמה המתארת דבר שהוא מצליח לעשות או נהנה ממנו.","success_indicator":"ב־4 מתוך 5 מפגשי פעילות, יציין או יבחר חוזקה אחת המתאימה לו בעזרת שאלה או תמונה, עד הערכת אמצע שנה (ינואר 2027)."},{"objective":"יבחר פעילות קצרה הקשורה לחוזקה שלו וישלים בה שני שלבים מותאמים.","success_indicator":"ב־3 מתוך 4 פעילויות שנבחרו, ישלים שני שלבים ויבחר דרך אחת שבה הצליח, עם תיווך לפי הצורך, עד הערכת אמצע שנה (ינואר 2027)."}]},{"profession_key":"emotional_therapist","profession_label":"טיפול רגשי","category":"ויסות רגשי, עמידה בגבולות והתמודדות עם הפסד","category_he":"זיהוי כעס ובחירת דרך ויסות","base_goal":"זיהוי סימנים גופניים של כעס לפני התפרצות ובחירת אסטרטגיית ויסות","goal_he":"זיהוי סימן אישי של כעס ובקשת תמיכה","target_age_min":6,"target_age_max":6,"short_term_objectives":[{"objective":"יזהה סימן אישי אחד של כעס מתוך סימנים שסוכמו עמו מראש, באמצעות מילה, תמונה או מחווה.","success_indicator":"ב־3 מתוך 4 מצבי תסכול, יזהה או יסמן סימן אישי אחד לפני חזרה לפעילות, עם רמז מותאם לפי הצורך, עד הערכת אמצע שנה (ינואר 2027)."},{"objective":"יבחר דרך ויסות מוסכמת או יבקש עזרת מבוגר מוכר כאשר הוא מזהה סימן של כעס.","success_indicator":"ב־3 מתוך 4 מצבי קושי, יבקש או יבחר אסטרטגיית ויסות מוסכמת ויחזור לפעילות בתוך חמש דקות ככל שמתאים לו, עד הערכת אמצע שנה (ינואר 2027)."}]},{"profession_key":"emotional_therapist","profession_label":"טיפול רגשי","category":"ויסות רגשי, עמידה בגבולות והתמודדות עם הפסד","category_he":"התמודדות עם תסכול במשחק","base_goal":"חוויית תסכול מבוקר בתוך מרחב מוגן עם ליווי המטפל","goal_he":"התמודדות הדרגתית עם תסכול במשחק מלווה","target_age_min":5,"target_age_max":6,"short_term_objectives":[{"objective":"ישתתף במשחק קצר הכולל המתנה או שינוי תור, עם הכנה וליווי של מבוגר מוכר.","success_indicator":"ב־3 מתוך 4 משחקים מלווים, ימתין לתור אחד או יקבל שינוי קטן בכללים בעזרת הכנה מראש, עד הערכת אמצע שנה (ינואר 2027)."},{"objective":"יביע תסכול או יבקש עזרה במהלך המשחק ויבחר אם להמשיך, לעצור או לשנות פעילות.","success_indicator":"ב־3 מתוך 4 מצבי תסכול, יביע את הצורך שלו ויבחר אפשרות המשך אחת עם ליווי מותאם, ללא דרישה להמשיך כשהוא אינו פנוי לכך, עד הערכת אמצע שנה (ינואר 2027)."}]},{"profession_key":"behavior_analyst","profession_label":"מנתח/ת התנהגות","category":"היענות להוראות ומעברים חלקים בסדר היום","category_he":"הכנה למעבר מפעילות מועדפת","base_goal":"הפחתת חרדה ואי-ודאות לפני סיום פעילות מועדפת","goal_he":"הכנה צפויה למעבר מפעילות מועדפת","target_age_min":4,"target_age_max":6,"short_term_objectives":[{"objective":"יקבל התראה חזותית לפני סיום פעילות מועדפת ויבחר בין שתי פעילויות ההמשך האפשריות.","success_indicator":"ב־4 מתוך 5 מעברים בגן, יבחר פעילות המשך ויתחיל בה בתוך שתי דקות מההתראה, עם תזכורת אחת, עד הערכת אמצע שנה (ינואר 2027)."},{"objective":"יבקש זמן נוסף, עזרה או הפסקה לפני מעבר באמצעות אמצעי תקשורת מוסכם.","success_indicator":"ב־3 מתוך 4 מעברים מאתגרים, יביע בקשה אחת מוסכמת לפני המעבר או יתחיל בפעילות ההמשך לאחר זמן שהוגדר יחד, עד הערכת אמצע שנה (ינואר 2027)."}]},{"profession_key":"behavior_analyst","profession_label":"מנתח/ת התנהגות","category":"היענות להוראות ומעברים חלקים בסדר היום","category_he":"התקדמות בשלבים קצרים","base_goal":"יצירת מומנטום חיובי (3 בקשות קלות ומהנות $\\leftarrow$ בקשת המטרה הקשה)","goal_he":"התקדמות הדרגתית בפעילות באמצעות שלבים מוכרים","target_age_min":4,"target_age_max":6,"short_term_objectives":[{"objective":"ישלים שני שלבים מוכרים בפעילות שבחר לפני הצעה לשלב חדש או מאתגר יותר.","success_indicator":"ב־4 מתוך 5 פעילויות, ישלים שני שלבים מוכרים ואז יבחר אם לנסות שלב נוסף, עם חיזוק חיובי מוסכם, עד הערכת אמצע שנה (ינואר 2027)."},{"objective":"ישתתף בצעד פעילות קצר לאחר רצף קצר של פעולות משחק מוכרות, תוך אפשרות לבקש עזרה או הפסקה.","success_indicator":"ב־4 מתוך 5 הזדמנויות, יתחיל צעד אחד לאחר שתי פעולות מוכרות, עם בחירה או בקשת הפסקה זמינה, עד הערכת אמצע שנה (ינואר 2027)."}]},{"profession_key":"behavior_analyst","profession_label":"מנתח/ת התנהגות","category":"סרבנות והימנעות ממשימות לימודיות (Task Avoidance)","category_he":"בקשת הפסקה או עזרה","base_goal":"החלפת התנהגות מאתגרת בפנייה מילולית/חזותית תקנית לקבלת הפוגה","goal_he":"הבעת בקשת הפסקה או עזרה בזמן קושי","target_age_min":4,"target_age_max":6,"short_term_objectives":[{"objective":"יבקש הפסקה או עזרה בתחילת קושי באמצעות מילה, מחווה, תמונה או אמצעי תקשורת מותאם.","success_indicator":"ב־4 מתוך 5 הזדמנויות שבהן פעילות נעשית מאתגרת, יביע בקשת הפסקה או עזרה בדרך מוסכמת, עם עד רמז אחד, עד הערכת אמצע שנה (ינואר 2027)."},{"objective":"לאחר הפסקה מוסכמת, יבחר אם לחזור לפעילות, להמשיך בשלב קטן או לבקש התאמה.","success_indicator":"ב־3 מתוך 4 הפסקות, יבחר אפשרות המשך אחת ויבצע אותה עם תמיכה מותאמת, ללא מניעת הפסקה נדרשת, עד הערכת אמצע שנה (ינואר 2027)."}]},{"profession_key":"behavior_analyst","profession_label":"מנתח/ת התנהגות","category":"סרבנות והימנעות ממשימות לימודיות (Task Avoidance)","category_he":"השתתפות בצעד פעילות קצר","base_goal":"התניית ביצוע מקטעי משימה בקבלת חיזוק מיידי ומובחן","goal_he":"השתתפות מדורגת בפעילות קצרה עם חיזוק מוסכם","target_age_min":4,"target_age_max":6,"short_term_objectives":[{"objective":"ישלים שלב אחד בפעילות קצרה שנבחרה יחד, ולאחריו יקבל חיזוק חיובי שסוכם מראש.","success_indicator":"ב־4 מתוך 5 פעילויות קצרות, ישלים שלב אחד שנבחר ויקבל חיזוק חיובי מוסכם מיד אחריו, עד הערכת אמצע שנה (ינואר 2027)."},{"objective":"יבחר בין שתי פעילויות או דרכי ביצוע ויתחיל שלב קצר לאחר הצגת הרצף החזותי.","success_indicator":"ב־4 מתוך 5 הזדמנויות, יבחר אפשרות אחת ויתחיל שלב קצר בתוך שתי דקות, עם תזכורת אחת, עד הערכת אמצע שנה (ינואר 2027)."}]}]$approved_data$::jsonb;
  invalid_rows INTEGER;
  mismatched_rows INTEGER;
BEGIN
  IF jsonb_typeof(approved_rows) <> 'array'
     OR jsonb_array_length(approved_rows) = 0 THEN
    RAISE EXCEPTION 'Approved goal-bank payload must be a non-empty JSON array';
  END IF;

  SELECT count(*) INTO invalid_rows
  FROM jsonb_to_recordset(approved_rows) AS row_data(
    profession_key TEXT, profession_label TEXT, category TEXT, category_he TEXT,
    base_goal TEXT, goal_he TEXT, target_age_min INTEGER, target_age_max INTEGER,
    short_term_objectives JSONB
  )
  WHERE nullif(trim(profession_label), '') IS NULL
     OR nullif(trim(category), '') IS NULL
     OR nullif(trim(category_he), '') IS NULL
     OR nullif(trim(base_goal), '') IS NULL
     OR nullif(trim(goal_he), '') IS NULL
     OR target_age_min IS NULL
     OR target_age_max IS NULL
     OR target_age_min > target_age_max
     OR jsonb_typeof(short_term_objectives) IS DISTINCT FROM 'array'
     OR CASE WHEN jsonb_typeof(short_term_objectives) = 'array'
          THEN jsonb_array_length(short_term_objectives) = 0
          ELSE true
        END
     OR EXISTS (
       SELECT 1
       FROM jsonb_array_elements(
         CASE WHEN jsonb_typeof(short_term_objectives) = 'array'
           THEN short_term_objectives ELSE '[]'::jsonb END
       ) AS objective(value)
       WHERE nullif(trim(objective.value ->> 'objective'), '') IS NULL
          OR nullif(trim(objective.value ->> 'success_indicator'), '') IS NULL
     );

  IF invalid_rows > 0 THEN
    RAISE EXCEPTION 'Approved goal-bank payload contains % incomplete records', invalid_rows;
  END IF;

  -- Some isolated test databases lack approved rows that are already present
  -- in production. Seed only missing identities, making schema replay safe.
  WITH approved AS (
    SELECT *
    FROM jsonb_to_recordset(approved_rows) AS row_data(
      profession_key TEXT, profession_label TEXT, category TEXT, category_he TEXT,
      base_goal TEXT, goal_he TEXT, target_age_min INTEGER, target_age_max INTEGER,
      short_term_objectives JSONB
    )
  )
  INSERT INTO public.goal_bank (
    profession, category, base_goal, age_min, age_max,
    goal_he, category_he, short_term_objectives, indicators
  )
  SELECT
    approved.profession_label,
    approved.category,
    approved.base_goal,
    approved.target_age_min,
    approved.target_age_max,
    approved.goal_he,
    approved.category_he,
    approved.short_term_objectives,
    (
      SELECT jsonb_agg(item.value -> 'success_indicator' ORDER BY item.ordinality)
      FROM jsonb_array_elements(approved.short_term_objectives)
        WITH ORDINALITY AS item(value, ordinality)
    )
  FROM approved
  WHERE NOT EXISTS (
    SELECT 1
    FROM public.goal_bank AS existing
    WHERE existing.profession = approved.profession_label
      AND existing.category = approved.category
      AND existing.base_goal = approved.base_goal
      AND existing.age_min <= approved.target_age_max
      AND existing.age_max >= approved.target_age_min
  );

  WITH approved AS (
    SELECT *
    FROM jsonb_to_recordset(approved_rows) AS row_data(
      profession_key TEXT, profession_label TEXT, category TEXT, category_he TEXT,
      base_goal TEXT, goal_he TEXT, target_age_min INTEGER, target_age_max INTEGER,
      short_term_objectives JSONB
    )
  )
  UPDATE public.goal_bank AS bank
  SET goal_he = approved.goal_he,
      category_he = approved.category_he,
      short_term_objectives = approved.short_term_objectives,
      indicators = (
        SELECT jsonb_agg(item.value -> 'success_indicator' ORDER BY item.ordinality)
        FROM jsonb_array_elements(approved.short_term_objectives)
          WITH ORDINALITY AS item(value, ordinality)
      )
  FROM approved
  WHERE bank.profession = approved.profession_label
    AND bank.category = approved.category
    AND bank.base_goal = approved.base_goal
    AND bank.age_min <= approved.target_age_max
    AND bank.age_max >= approved.target_age_min;

  WITH approved AS (
    SELECT *
    FROM jsonb_to_recordset(approved_rows) AS row_data(
      profession_key TEXT, profession_label TEXT, category TEXT, category_he TEXT,
      base_goal TEXT, goal_he TEXT, target_age_min INTEGER, target_age_max INTEGER,
      short_term_objectives JSONB
    )
  )
  SELECT count(*) INTO mismatched_rows
  FROM approved
  WHERE NOT EXISTS (
    SELECT 1
    FROM public.goal_bank AS bank
    WHERE bank.profession = approved.profession_label
      AND bank.category = approved.category
      AND bank.base_goal = approved.base_goal
      AND bank.age_min <= approved.target_age_max
      AND bank.age_max >= approved.target_age_min
      AND bank.goal_he IS NOT DISTINCT FROM approved.goal_he
      AND bank.category_he IS NOT DISTINCT FROM approved.category_he
      AND bank.short_term_objectives IS NOT DISTINCT FROM approved.short_term_objectives
      AND bank.indicators IS NOT DISTINCT FROM (
        SELECT jsonb_agg(item.value -> 'success_indicator' ORDER BY item.ordinality)
        FROM jsonb_array_elements(approved.short_term_objectives)
          WITH ORDINALITY AS item(value, ordinality)
      )
  );

  IF mismatched_rows > 0 THEN
    RAISE EXCEPTION
      'Approved goal-bank verification failed for % goal records',
      mismatched_rows;
  END IF;
END;
$migration$;
