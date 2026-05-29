# Distributed Sample Overview

_Generated: 2026-05-08 14:14_  |  _Rows per part: 10,000 (first + middle + last)_

---
## 4G / LTE Dataset

| Property | Value |
|----------|-------|
| Source | `Dataset_new\Dataset\Output_ALL_4G_KPI.csv` |
| File size | 5.27 GB |
| Rows in distributed sample | 30,000 (~10,000 × 3 parts) |
| Number of columns | 56 |
| Detected time column | `Time` |
| Timestamp range | n/a → n/a |
| Unique sites (`site1_`) | 2102 |
| Unique cells (`Cell FDD TDD Indication`) | 2 |

### All Column Names

```
    1. Time
    2. site1_
    3. Cell FDD TDD Indication
    4. site2___
    5. LocalCell Id
    6. site3_
    7. Integrity
    8. FT_4G/LTE AVERAGE REPORTED CQI
    9. FT_4G/LTE CALL SETUP SUCCESS RATE
   10. FT_4G/LTE CONGESTED CELLS RATE
   11. FT_4G/LTE DL TRAFFIC VOLUME (GBYTES)
   12. FT_4G/LTE DL&UL TRAFFIC VOLUME (GBYTES)
   13. FT_4G/LTE DROP CALL RATE
   14. FT_4G/LTE DROP CALL RATE - VOLTE(%)
   15. FT_4G/LTE DROP CALL RATE FOR CARRIER AGREGGATION(%)
   16. FT_4G/LTE eRAN Drop Call Rate MAJ (without VoLTE)
   17. FT_4G/LTE PAGING DISCARD RATE
   18. FT_4G/LTE RADIO DOWNLINK DELAY(ms)
   19. FT_4G/LTE UL TRAFFIC VOLUME (GBYTES)
   20. FT_4G/LTE VOLTE TRAFFIC VOLUME (GBYTES)
   21. FT_AVE 4G/LTE DL THRPUT (ALL) (KBITS/SEC)
   22. FT_AVE 4G/LTE DL USER THRPUT (ALL) (KBPS)(kB/s)
   23. FT_AVE 4G/LTE DL USER THRPUT without Last TTI(ALL) (KBPS)(kbit/s)
   24. FT_AVE 4G/LTE UL THRPUT (ALL) (KBITS/SEC)
   25. FT_Ave 4G/LTE UL User Thrput (ALL) (kbps)
   26. FT_AVERAGE NB OF CA UEs RRC CONNECTED(number)
   27. FT_AVERAGE NB OF USERS (UEs RRC CONNECTED)
   28. FT_AVERAGE NUMBER OF UE QUEUED DL
   29. FT_AVERAGE NUMBER OF UE QUEUED UL
   30. FT_AVERAGE NUMBER OF UE SCHEDULED PER ACTIVE TTI DL (FDD)(number)
   31. FT_AVERAGE NUMBER OF UE SCHEDULED PER ACTIVE TTI UL (TDD)
   32. FT_AVERAGE NUMBER OF UE SCHEDULED PER TTI DL(number)
   33. FT_AVERAGE NUMBER OF UE SCHEDULED PER TTI UL(number)
   34. FT_AVERAGE NUMBER OF VOIP UESERS IN A CELL(number)
   35. FT_CA USERS THROUGHPUT(kbit/s)
   36. FT_CS FALLBACK SUCCESS RATE (4G SIDE ONLY)
   37. FT_CS FALLBACK TO WCDMA RATIO
   38. FT_ERAB SETUP SUCCESS RATE
   39. FT_ERAB SETUP SUCCESS RATE (ALL)(%)
   40. FT_ERAB SETUP SUCCESS RATE (init)
   41. FT_INTER-RAT HO RATIO (LTE TO WCDMA)
   42. FT_INTER-RAT HO SUCCESS RATE (LTE TO GSM)
   43. FT_INTER-RAT HO SUCCESS RATE (LTE TO WCDMA)
   44. FT_INTER-RAT HO SUCCESS RATE FOR SRVCC (LTE TO GSM)(%)
   45. FT_INTER-RAT HO SUCCESS RATE FOR SRVCC (LTE TO WCDMA)(%)
   46. FT_INTRA-RAT HO SUCCESS RATE(%)
   47. FT_PHYSICAL RESOURCE BLOCKS LOAD DL(%)
   48. FT_PHYSICAL RESOURCE BLOCKS LOAD UL
   49. FT_RRC SUCCESS RATE
   50. FT_S1 SUCCESS RATE
   51. FT_UL.Interference
   52. FT_VOLTE DEDICATED ERAB SETUP SUCCESS RATE(%)
   53. FT_AVE 4G/LTE DL THRPUT (ALL) (MBITS/SEC)(Mbit/s)
   54. FT_AVE 4G/LTE DL USER THRPUT without Last TTI(ALL) (MBPS)(Mbit/s)
   55. FT_AVE 4G/LTE UL THRPUT (ALL) (MBITS/SEC)(Mbit/s)
   56. FT_Ave 4G/LTE UL User Thrput (ALL) (mbps)(Mbit/s)
```

### Detected KPI Columns

- **PRB** (2): `FT_PHYSICAL RESOURCE BLOCKS LOAD DL(%)`, `FT_PHYSICAL RESOURCE BLOCKS LOAD UL`
- **Throughput** (10): `FT_AVE 4G/LTE DL THRPUT (ALL) (KBITS/SEC)`, `FT_AVE 4G/LTE DL USER THRPUT (ALL) (KBPS)(kB/s)`, `FT_AVE 4G/LTE DL USER THRPUT without Last TTI(ALL) (KBPS)(kbit/s)`, `FT_AVE 4G/LTE UL THRPUT (ALL) (KBITS/SEC)`, `FT_Ave 4G/LTE UL User Thrput (ALL) (kbps)`, `FT_CA USERS THROUGHPUT(kbit/s)`, `FT_AVE 4G/LTE DL THRPUT (ALL) (MBITS/SEC)(Mbit/s)`, `FT_AVE 4G/LTE DL USER THRPUT without Last TTI(ALL) (MBPS)(Mbit/s)`, `FT_AVE 4G/LTE UL THRPUT (ALL) (MBITS/SEC)(Mbit/s)`, `FT_Ave 4G/LTE UL User Thrput (ALL) (mbps)(Mbit/s)`
- **Users** (16): `FT_AVE 4G/LTE DL USER THRPUT (ALL) (KBPS)(kB/s)`, `FT_AVE 4G/LTE DL USER THRPUT without Last TTI(ALL) (KBPS)(kbit/s)`, `FT_Ave 4G/LTE UL User Thrput (ALL) (kbps)`, `FT_AVERAGE NB OF CA UEs RRC CONNECTED(number)`, `FT_AVERAGE NB OF USERS (UEs RRC CONNECTED)`, `FT_AVERAGE NUMBER OF UE QUEUED DL`, `FT_AVERAGE NUMBER OF UE QUEUED UL`, `FT_AVERAGE NUMBER OF UE SCHEDULED PER ACTIVE TTI DL (FDD)(number)`, `FT_AVERAGE NUMBER OF UE SCHEDULED PER ACTIVE TTI UL (TDD)`, `FT_AVERAGE NUMBER OF UE SCHEDULED PER TTI DL(number)`, `FT_AVERAGE NUMBER OF UE SCHEDULED PER TTI UL(number)`, `FT_AVERAGE NUMBER OF VOIP UESERS IN A CELL(number)`, `FT_CA USERS THROUGHPUT(kbit/s)`, `FT_RRC SUCCESS RATE`, `FT_AVE 4G/LTE DL USER THRPUT without Last TTI(ALL) (MBPS)(Mbit/s)`, `FT_Ave 4G/LTE UL User Thrput (ALL) (mbps)(Mbit/s)`
- **CQI** (1): `FT_4G/LTE AVERAGE REPORTED CQI`
- **SINR** (0): _none_
- **RSRP** (0): _none_
- **RSRQ** (0): _none_
- **Traffic** (4): `FT_4G/LTE DL TRAFFIC VOLUME (GBYTES)`, `FT_4G/LTE DL&UL TRAFFIC VOLUME (GBYTES)`, `FT_4G/LTE UL TRAFFIC VOLUME (GBYTES)`, `FT_4G/LTE VOLTE TRAFFIC VOLUME (GBYTES)`
- **Drop Rate** (4): `FT_4G/LTE DROP CALL RATE`, `FT_4G/LTE DROP CALL RATE - VOLTE(%)`, `FT_4G/LTE DROP CALL RATE FOR CARRIER AGREGGATION(%)`, `FT_4G/LTE eRAN Drop Call Rate MAJ (without VoLTE)`
- **Setup Success** (13): `FT_4G/LTE CALL SETUP SUCCESS RATE`, `FT_CS FALLBACK SUCCESS RATE (4G SIDE ONLY)`, `FT_ERAB SETUP SUCCESS RATE`, `FT_ERAB SETUP SUCCESS RATE (ALL)(%)`, `FT_ERAB SETUP SUCCESS RATE (init)`, `FT_INTER-RAT HO SUCCESS RATE (LTE TO GSM)`, `FT_INTER-RAT HO SUCCESS RATE (LTE TO WCDMA)`, `FT_INTER-RAT HO SUCCESS RATE FOR SRVCC (LTE TO GSM)(%)`, `FT_INTER-RAT HO SUCCESS RATE FOR SRVCC (LTE TO WCDMA)(%)`, `FT_INTRA-RAT HO SUCCESS RATE(%)`, `FT_RRC SUCCESS RATE`, `FT_S1 SUCCESS RATE`, `FT_VOLTE DEDICATED ERAB SETUP SUCCESS RATE(%)`
- **Handover** (6): `FT_INTER-RAT HO RATIO (LTE TO WCDMA)`, `FT_INTER-RAT HO SUCCESS RATE (LTE TO GSM)`, `FT_INTER-RAT HO SUCCESS RATE (LTE TO WCDMA)`, `FT_INTER-RAT HO SUCCESS RATE FOR SRVCC (LTE TO GSM)(%)`, `FT_INTER-RAT HO SUCCESS RATE FOR SRVCC (LTE TO WCDMA)(%)`, `FT_INTRA-RAT HO SUCCESS RATE(%)`
- **Interference** (1): `FT_UL.Interference`
- **Delay** (1): `FT_4G/LTE RADIO DOWNLINK DELAY(ms)`

---

## 5G / NR Dataset

| Property | Value |
|----------|-------|
| Source | `Dataset_new\Dataset\Output_ALL_5G_KPI.csv` |
| File size | 0.71 GB |
| Rows in distributed sample | 30,000 (~10,000 × 3 parts) |
| Number of columns | 67 |
| Detected time column | `Time` |
| Timestamp range | n/a → n/a |
| Unique sites (`site1_`) | 1114 |
| Unique cells (`NR Cell ID`) | 17 |

### All Column Names

```
    1. Time
    2. site1_
    3. site2___
    4. NR Cell ID
    5. site3_
    6. Integrity
    7. FT_5G/NR DL TRAFFIC VOLUME (GBYTES)(GB)
    8. FT_5G/NR DL&UL TRAFFIC VOLUME (GBYTES)
    9. FT_5G/NR UL TRAFFIC VOLUME (GBYTES)(GB)
   10. FT_AVE 5G/NR DL USER THRPUT (KBPS)(kbit/s)
   11. FT_AVE 5G/NR UL USER THRPUT (KBPS(kbit/s)
   12. FT_AVERAGE NB OF NSA DC USERS(number)
   13. FT_Average Reported CQI
   14. FT_AVG NB OF UE QUEUED DL(number)
   15. FT_Inter-SgNB PSCell Change Success Rate (NSA)(%)
   16. FT_Interference
   17. FT_Intra-SgNB PSCell Change SR(%)
   18. FT_NSA DRB Drop Rate(%)
   19. FT_NSA DRB Establishment SR
   20. FT_NSA SgNB Abnormal Release Rate(%)
   21. FT_PRB used for PUSCH load
   22. FT_RRC_Max
   23. FT_RRC_Mean
   24. FT_Total DL PRB Load(%)
   25. FT_Total UL PRB Load
   26. OG_5G/NR DL Traffic Volume
   27. OG_5G/NR NSA Drop Call Rate
   28. OG_5G/NR NSA Setup Success Rate
   29. OG_5G/NR UL Traffic Volume
   30. OG_Ave 5G/NR DL User Thrput (kbps)
   31. OG_Ave 5G/NR UL User Thrput (kbps)
   32. OG_Average Nb of NSA DC Users
   33. OG_Inter-SgNB PSCell Change Success Rate
   34. OG_Intra-SgNB PSCell Change Success Rate
   35. OG_N.User.RRCConn.Active.DL.Avg
   36. OG_Physical Resource Blocks Load DL
   37. OG_Physical Resource Blocks Load UL
   38. service delay
   39. Uplink RBLER
   40. User Downlink Average Throughput (DU)
   41. ARCH_QoS SgNB Addition SR
   42. NSA SgNB addition success rate(%)
   43. SgNB Addition Success Rate
   44. SgNB Addition Success Rate (CU)
   45. N.NsaDc.DRB.Add.Att
   46. N.NsaDc.DRB.Add.Att.Fail.TNL.S1
   47. N.NsaDc.DRB.Add.Att.Fail.TNL.S1.Res
   48. N.NsaDc.DRB.Add.Att.Fail.TNL.X2
   49. N.NsaDc.DRB.Add.Att.Fail.TNL.X2.Res
   50. N.NsaDc.DRB.Add.Att.Succ
   51. N.NsaDc.DRB.Add.Succ
   52. N.NsaDc.InterSgNB.SgNB.Add.Ack
   53. N.NsaDc.InterSgNB.SgNB.Add.Att
   54. N.NsaDc.InterSgNB.SgNB.Add.Succ
   55. N.NsaDc.SgNB.Add.Ack
   56. N.NsaDc.SgNB.Add.Att
   57. N.NsaDc.SgNB.Add.Att.1
   58. N.NsaDc.SgNB.Add.Fail.Radio
   59. N.NsaDc.SgNB.Add.Fail.Radio.License
   60. N.NsaDc.SgNB.Add.Fail.Radio.NoRes
   61. N.NsaDc.SgNB.Add.Fail.Radio.UeCapability
   62. N.NsaDc.SgNB.Add.Fail.TNL
   63. N.NsaDc.SgNB.Add.Succ
   64. N.NsaDc.SgNB.Add.Succ.1
   65. N.NsaDc.SgNB.Rel.InitialAdd.RachFail
   66. SgNB Addition Success Rate(%)
   67. SgNB Addition Success Rate(Failure Times)
```

### Detected KPI Columns

- **PRB** (5): `FT_PRB used for PUSCH load`, `FT_Total DL PRB Load(%)`, `FT_Total UL PRB Load`, `OG_Physical Resource Blocks Load DL`, `OG_Physical Resource Blocks Load UL`
- **Throughput** (5): `FT_AVE 5G/NR DL USER THRPUT (KBPS)(kbit/s)`, `FT_AVE 5G/NR UL USER THRPUT (KBPS(kbit/s)`, `OG_Ave 5G/NR DL User Thrput (kbps)`, `OG_Ave 5G/NR UL User Thrput (kbps)`, `User Downlink Average Throughput (DU)`
- **Users** (12): `FT_AVE 5G/NR DL USER THRPUT (KBPS)(kbit/s)`, `FT_AVE 5G/NR UL USER THRPUT (KBPS(kbit/s)`, `FT_AVERAGE NB OF NSA DC USERS(number)`, `FT_AVG NB OF UE QUEUED DL(number)`, `FT_RRC_Max`, `FT_RRC_Mean`, `OG_Ave 5G/NR DL User Thrput (kbps)`, `OG_Ave 5G/NR UL User Thrput (kbps)`, `OG_Average Nb of NSA DC Users`, `OG_N.User.RRCConn.Active.DL.Avg`, `User Downlink Average Throughput (DU)`, `N.NsaDc.SgNB.Add.Fail.Radio.UeCapability`
- **CQI** (1): `FT_Average Reported CQI`
- **SINR** (0): _none_
- **RSRP** (0): _none_
- **RSRQ** (0): _none_
- **Traffic** (5): `FT_5G/NR DL TRAFFIC VOLUME (GBYTES)(GB)`, `FT_5G/NR DL&UL TRAFFIC VOLUME (GBYTES)`, `FT_5G/NR UL TRAFFIC VOLUME (GBYTES)(GB)`, `OG_5G/NR DL Traffic Volume`, `OG_5G/NR UL Traffic Volume`
- **Drop Rate** (2): `FT_NSA DRB Drop Rate(%)`, `OG_5G/NR NSA Drop Call Rate`
- **Setup Success** (11): `FT_Inter-SgNB PSCell Change Success Rate (NSA)(%)`, `FT_NSA DRB Establishment SR`, `OG_5G/NR NSA Setup Success Rate`, `OG_Inter-SgNB PSCell Change Success Rate`, `OG_Intra-SgNB PSCell Change Success Rate`, `ARCH_QoS SgNB Addition SR`, `NSA SgNB addition success rate(%)`, `SgNB Addition Success Rate`, `SgNB Addition Success Rate (CU)`, `SgNB Addition Success Rate(%)`, `SgNB Addition Success Rate(Failure Times)`
- **Handover** (4): `FT_Inter-SgNB PSCell Change Success Rate (NSA)(%)`, `FT_Intra-SgNB PSCell Change SR(%)`, `OG_Inter-SgNB PSCell Change Success Rate`, `OG_Intra-SgNB PSCell Change Success Rate`
- **Interference** (1): `FT_Interference`
- **Delay** (1): `service delay`
