# Decisions

1. **Use the shared Condense Kafka as the only broker.** It's the one we have access to and the simulator writes to it. No NATS or Mongo for now.
2. **One JS transform in Condense does all the logic.** I know JS, and the judges care most about how Condense is used.
3. **Dashboard reads Kafka directly and pushes to the browser with SSE.** There's no HTTP output connector in our library. Needs a reachability test first.
4. **Simple rules, no ML.** Easy to explain and test in 48 hours.
5. **Run the Next.js app on a normal Node host**, not serverless, because the Kafka consumer has to stay connected.
6. **Write our own GPS generator, keep the official simulator deployed too.** The simulator shows Running but sends nothing (same for other teams), and organisers said our own data is fine. Our vans also give better stop-and-wait patterns for the demo.
7. **One output topic** with a `type` field instead of separate topics. Fewer moving parts.
