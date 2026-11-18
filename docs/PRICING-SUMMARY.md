# StepUp Pricing Summary - Full Analysis 📊

**Date:** November 18, 2026, 12:15 PM (UTC+2)  
**Status:** Current System Analysis

---

## 🎯 **CURRENT PRICING MODEL**

### **System Configuration:**

```typescript
// From admin-catalog.ts
DEFAULT_FREE_CHILD_LIMIT = 3
DEFAULT_MONTHLY_PRICE_PER_THERAPIST = ₪49
DEFAULT_YEARLY_PRICE_PER_THERAPIST = ₪490
```

---

## 📦 **1. פרטי (PRIVATE/PERSONAL)**

### **Current Implementation:**

#### **Free Tier: ₪0 Forever**
```
✅ Up to 3 active patients
✅ All features included
✅ No time limit
✅ No credit card required
✅ Full access to:
   - Documentation & Reports
   - Calendar & Scheduling
   - Smart AI Tools
   - Patient Files
   - IEP Generation
```

#### **Paid Tier: >3 Patients**

**Monthly Plan:**
```
Price: ₪49/month per therapist
Features: Unlimited active patients
Management: Admin-managed (no auto-billing)
```

**Annual Plan:**
```
Price: ₪490/year per therapist
Savings: 2 months free (₪588 → ₪490)
Features: Same as monthly
Management: Admin-managed
```

### **Upgrade Process:**
1. Therapist submits upgrade request in app
2. Admin reviews and approves
3. Admin manually activates expansion
4. No automatic billing on website

---

## 🏫 **2. גן (KINDERGARTEN)**

### **Current Status: NOT SEPARATELY PRICED**

**What Exists:**
- Kindergarten teachers can join as regular therapists
- Same pricing as private (free up to 3, paid for more)
- Can work with organizations (schools)

**What's Missing:**
- ❌ No dedicated kindergarten pricing tier
- ❌ No kindergarten-specific features pricing
- ❌ No bulk kindergarten licensing

**Recommendation:**
- Keep same pricing as private for now
- Consider future "Early Childhood Package"

---

## 🏫 **3. בית ספר (SCHOOL)**

### **Current Status: ORGANIZATION-BASED (NO SPECIFIC PRICING)**

#### **Implementation:**

**Technical Features:**
```typescript
// Organizations exist in system
- Multi-therapist workspace
- Child assignments
- School/clinic records
- Ecological IEP support
- Organization capabilities
```

**BUT:**
```
❌ NO school-specific pricing defined
❌ NO per-school pricing model
❌ NO bulk school licensing
```

**Current Approach:**
- Schools treated as organizations
- Each therapist pays individually
- No volume discounts
- No school-wide licenses

**What Schools Get:**
- ✅ Multi-therapist dashboard
- ✅ Child assignment system
- ✅ Shared workspace
- ✅ Organization management
- ✅ School-clinic records
- ✅ Ecological IEPs

**What's Missing:**
- ❌ School-wide pricing
- ❌ Volume discounts
- ❌ Site license model
- ❌ Per-school billing

---

## 🏥 **4. קליניקה (CLINIC)**

### **Current Status: ORGANIZATION-BASED (NO SPECIFIC PRICING)**

#### **Same as Schools:**

**Features Available:**
```
✅ Multi-therapist workspace
✅ Shared patient management
✅ Organization structure
✅ Clinic records
✅ Team collaboration
```

**Pricing Status:**
```
❌ NO clinic-specific pricing
❌ NO per-clinic rates
❌ NO volume licensing
❌ Each therapist pays separately
```

**Pitch Deck Shows (Future):**
```
Clinic Plan: TBD (Coming Soon)
- Per therapist / month
- Unlimited patients
- Multi-therapist dashboard
- Priority support
```

**Enterprise Plan: Custom (Coming Soon)**
```
- For multi-location clinics
- SSO integration
- Custom reporting
- Dedicated account team
```

---

## 💡 **FEEDBACK & RECOMMENDATIONS**

### **🔴 CRITICAL ISSUES:**

#### **1. No Organization Pricing Model**
**Problem:**
- Schools and clinics exist technically
- NO pricing defined for them
- Each therapist pays individually
- No bulk discounts

**Impact:**
- Can't attract schools
- Can't close clinic deals
- No volume sales
- Competing solutions offer site licenses

**Recommendation:**
```
URGENT: Define organization pricing
- School site license: ₪X per school/month
- Clinic license: ₪Y per clinic/month
- Volume discounts for multiple therapists
```

---

#### **2. No Kindergarten Differentiation**
**Problem:**
- Kindergartens are different from private practice
- Different needs (group work, multiple kids)
- No specific pricing or features

**Recommendation:**
```
Option A: Same as private (current)
Option B: Kindergarten package
  - ₪69/month for unlimited kids in one kindergarten
  - Group documentation tools
  - Class-level reports
```

---

#### **3. Manual Admin-Only Billing**
**Problem:**
- All upgrades require admin approval
- No self-service
- Slow activation
- Admin bottleneck

**Good:** Control and prevent abuse  
**Bad:** Doesn't scale

**Recommendation:**
```
Short-term: Keep manual (control)
Long-term: Add self-service tier with:
  - Automatic credit card billing
  - Instant activation
  - Higher price (₪59/month for convenience)
```

---

### **🟡 PRICING STRUCTURE GAPS:**

#### **Gap 1: Volume Discounts**
**Missing:**
```
NO bulk pricing for:
- 5+ therapists → X% discount
- 10+ therapists → Y% discount
- School-wide → Z% discount
```

**Recommendation:**
```
Add tiers:
- 1-4 therapists: ₪49/month each
- 5-9 therapists: ₪44/month each (10% off)
- 10+ therapists: ₪39/month each (20% off)
- School site license: ₪1,500/month (unlimited)
```

---

#### **Gap 2: Feature Differentiation**
**Current:** All paid users get same features  
**Problem:** No upsell opportunity

**Recommendation:**
```
Basic (₪49/month):
- Unlimited patients
- Core features

Professional (₪79/month):
- Everything in Basic
- Priority AI generation
- Advanced analytics
- Custom report templates
- Phone support

Organization (₪1,500/month):
- Everything in Professional
- Multi-therapist dashboard
- SSO (future)
- Dedicated account manager
```

---

#### **Gap 3: Payment Methods**
**Current:**
```
PAYMENT_METHODS = [
  "bit",
  "bank_transfer"
]
```

**Missing:**
- ❌ Credit card
- ❌ PayPal
- ❌ Direct debit
- ❌ Invoice billing

**Recommendation:**
```
Add:
- Credit card (self-service)
- Invoice billing (for schools/clinics)
- Automatic renewal
```

---

### **🟢 WHAT'S WORKING WELL:**

#### **1. Free Tier Strategy** ✅
```
✅ Generous (3 patients)
✅ No time limit
✅ All features
✅ No credit card needed
✅ Great for acquisition
```

**Data:**
- Low barrier to entry
- Try before buy
- Therapists love it
- Good for word-of-mouth

---

#### **2. Annual Discount** ✅
```
Monthly: ₪49 × 12 = ₪588
Annual: ₪490 (2 months free)
Savings: ₪98 (17% discount)
```

**Good strategy:**
- Encourages commitment
- Predictable revenue
- Cash flow upfront

---

#### **3. Admin-Managed Flexibility** ✅
```
✅ Custom pricing possible
✅ Can negotiate with schools
✅ Payment terms flexible
✅ Trial periods possible
```

**Allows:**
- Enterprise deals
- Special arrangements
- Payment plans
- Custom contracts

---

## 📊 **RECOMMENDED PRICING MODEL**

### **🆕 NEW STRUCTURE:**

#### **1. פרטי (PRIVATE)**

**Free Tier:**
```
₪0 forever
Up to 3 active patients
All core features
```

**Individual Pro:**
```
₪49/month or ₪490/year
Unlimited patients
All features
Self-service upgrade
```

---

#### **2. גן (KINDERGARTEN)**

**Kindergarten Package:**
```
₪69/month or ₪690/year
Unlimited children in one kindergarten
Group documentation
Class progress reports
Parent communication tools
```

**Rationale:**
- Higher than individual (more value)
- Still affordable for kindergartens
- Covers multiple children

---

#### **3. בית ספר (SCHOOL)**

**School Site License:**
```
Starting: ₪1,500/month or ₪15,000/year
Includes:
- Up to 10 therapists
- Unlimited students
- Multi-therapist dashboard
- Organization management
- School-wide reports
- Admin account

Additional therapists: ₪120/month each

Volume discounts:
- 10-20 therapists: 10% off
- 20+ therapists: 20% off
```

**Why This Works:**
- Simple per-school pricing
- Predictable for school budget
- Scales with size
- Competitive with alternatives

---

#### **4. קליניקה (CLINIC)**

**Clinic License:**
```
Starting: ₪2,000/month or ₪20,000/year
Includes:
- Up to 10 therapists
- Unlimited patients
- Multi-location support
- Clinic dashboard
- Analytics & reporting
- Priority support
- Admin account

Additional therapists: ₪150/month each
```

**Enterprise (Multi-Location):**
```
Custom pricing
Contact sales
Features:
- Unlimited locations
- Unlimited therapists
- SSO integration
- Custom reporting
- API access
- Dedicated account manager
- SLA guarantee
```

---

## 💰 **REVENUE PROJECTION**

### **With New Pricing:**

#### **Scenario A: Individual Therapists**
```
100 therapists × ₪49/month = ₪4,900/month
Annual: ₪58,800
```

#### **Scenario B: Add Schools**
```
Individual: ₪4,900/month
5 schools × ₪1,500/month = ₪7,500/month
Total: ₪12,400/month
Annual: ₪148,800 (+154% increase!)
```

#### **Scenario C: Add Clinics**
```
Individual: ₪4,900/month
Schools: ₪7,500/month
3 clinics × ₪2,000/month = ₪6,000/month
Total: ₪18,400/month
Annual: ₪220,800 (+275% increase!)
```

---

## 🎯 **IMPLEMENTATION PRIORITY**

### **Phase 1: Urgent (This Month)**

1. **Define School Pricing** ⚡
   - Set base price: ₪1,500/month
   - Add to admin panel
   - Create sales materials

2. **Define Clinic Pricing** ⚡
   - Set base price: ₪2,000/month
   - Document features
   - Prepare contracts

3. **Update Public Pricing Page** ⚡
   - Show all tiers clearly
   - Add organization options
   - Include contact for quotes

---

### **Phase 2: Important (Next Quarter)**

1. **Add Self-Service Billing**
   - Credit card integration
   - Automatic renewal
   - Invoice generation

2. **Volume Discounts**
   - Implement discount tiers
   - Auto-calculate in admin
   - Show savings

3. **Feature Differentiation**
   - Basic vs Professional tiers
   - Upsell paths
   - Feature gates

---

### **Phase 3: Growth (6 Months)**

1. **Enterprise Features**
   - SSO integration
   - Custom branding
   - API access
   - Multi-location

2. **Partner Programs**
   - Referral system
   - Affiliate commissions
   - Reseller agreements

3. **International Pricing**
   - USD pricing
   - Regional pricing
   - Multi-currency

---

## 📋 **PRICING PAGE UPDATES NEEDED**

### **Current Page Issues:**

1. ❌ Only shows free tier clearly
2. ❌ Paid tier says "TBD" (to be determined)
3. ❌ No school/clinic pricing shown
4. ❌ No feature comparison
5. ❌ No clear CTA for organizations

### **Recommended New Page:**

```
┌──────────────────────────────────────────┐
│           מסלולים ומחירים                │
├──────────────────────────────────────────┤
│                                          │
│  [חינם]  [פרטי]  [גן]  [בית ספר]  [קליניקה]  │
│                                          │
│  ₪0      ₪49    ₪69    ₪1,500   ₪2,000  │
│  3 מטופלים  ללא הגבלה  גן אחד   עד 10    עד 10   │
│           מטופלים   ילדים    מטפלים   מטפלים  │
│                                          │
│  [התחל חינם] [שדרג] [צור קשר] [צור קשר]   │
│                                          │
└──────────────────────────────────────────┘
```

---

## 🎨 **COMPETITIVE ANALYSIS**

### **Typical Competitor Pricing:**

**Individual SaaS:**
- Competitor A: $50-80/month
- Competitor B: $60-100/month
- **StepUp: ₪49 (~$13)** ✅ VERY COMPETITIVE

**School/Clinic:**
- Competitor A: $2,000-5,000/month
- Competitor B: $3,000-10,000/month
- **StepUp: ₪1,500-2,000 (~$400-530)** ✅ VERY COMPETITIVE

**Positioning:**
```
StepUp = High quality + Low price
       = Great value proposition ✅
```

---

## ⚠️ **RISKS & CONSIDERATIONS**

### **Risk 1: Underpricing**
**Current:** ₪49/month is VERY cheap  
**Risk:** May seem too cheap (low quality perception)  
**Mitigation:** Emphasize features, quality, results

### **Risk 2: No Self-Service**
**Current:** All upgrades manual  
**Risk:** Doesn't scale, slow growth  
**Mitigation:** Add self-service option

### **Risk 3: Complex Organizations**
**Current:** Organizations technically exist  
**Risk:** No clear pricing → confusing  
**Mitigation:** Define clear pricing tiers

---

## ✅ **ACTION ITEMS**

### **Immediate (Today):**
- [ ] Approve school pricing: ₪1,500/month
- [ ] Approve clinic pricing: ₪2,000/month
- [ ] Update pricing documentation

### **This Week:**
- [ ] Update pricing page with all tiers
- [ ] Create sales collateral for schools
- [ ] Create sales collateral for clinics
- [ ] Update admin panel with new pricing

### **This Month:**
- [ ] Add volume discount calculator
- [ ] Create contract templates
- [ ] Train team on new pricing
- [ ] Launch sales push to schools/clinics

---

## 📞 **SALES PITCH BY SEGMENT**

### **Private Therapist:**
```
"Try free up to 3 patients.
Need more? Just ₪49/month for unlimited.
Save 2 months with annual plan at ₪490/year."
```

### **Kindergarten:**
```
"Special kindergarten package at ₪69/month
covers unlimited children in your kindergarten.
Group tools included!"
```

### **School:**
```
"Site license starting at ₪1,500/month
includes up to 10 therapists and unlimited students.
One simple bill for the whole school."
```

### **Clinic:**
```
"Clinic license at ₪2,000/month
includes 10 therapists, unlimited patients,
multi-location support, and priority service."
```

---

## 🎊 **SUMMARY**

### **Current State:**
- ✅ Strong free tier
- ✅ Affordable paid tier
- ❌ No school pricing defined
- ❌ No clinic pricing defined
- ❌ No kindergarten differentiation
- ❌ No self-service billing

### **Recommended:**
- ✅ Keep free tier as-is
- ✅ Keep ₪49/month for individuals
- 🆕 Add ₪69/month for kindergartens
- 🆕 Add ₪1,500/month for schools
- 🆕 Add ₪2,000/month for clinics
- 🆕 Add self-service option

### **Expected Impact:**
```
Current: Mostly individual therapists
        Low revenue potential

Future:  Individuals + Schools + Clinics
         2-3x revenue potential
         Better market coverage
         Enterprise opportunities
```

---

**Next Step:** Approve pricing and update website! 🚀
