# Decisions

1. **Use the shared Condense Kafka as the only broker.** It's the one we have access to and the simulator writes to it. No NATS or Mongo.
2. **One JS transform in Condense does all the logic.** I know JS, and the judges care most about how Condense is used.
3. **Dashboard reads the transform over HTTP (Condense ingress), not Kafka directly.** There's no HTTP output connector in our library, and Vercel functions can't keep a Kafka consumer open. The transform already has the state, so it serves `/state` and `/events`. Direct Kafka mode is still there for a normal Node host.
4. **Simple rules, no ML.** Easy to explain and test in 48 hours.
5. **Write our own GPS generator, keep the official simulator deployed too.** The simulator's points are random worldwide, so they can't drive geofencing. Our vans give real stop-and-wait patterns in Bengaluru.
6. **One output topic** with a `type` field instead of separate topics. Fewer moving parts.
7. **Be honest about numbers.** Parked counts are observed. Arrivals, waits and time saved are predictions and the UI says so. A save is only counted when our command came before the plan change.
8. **New transform versions run as a new connector next to the old one**, with their own consumer group, and take over writing once caught up. Then the old one is deleted.
