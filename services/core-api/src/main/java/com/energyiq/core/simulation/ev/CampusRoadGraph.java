package com.energyiq.core.simulation.ev;

import com.energyiq.core.simulation.ev.EvModels.EvChargerTier;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Pure Java loader and Catmull-Rom spline evaluator matching THREE.CatmullRomCurve3(..., 'catmullrom', 0.45)
 * for canonical campus-road-graph-v1.json. Guarantees backend-authoritative position/heading parity.
 */
public final class CampusRoadGraph {
    public static final String RESOURCE_PATH = "/campus-road-graph-v1.json";
    private static final int ARC_DIVISIONS = 200;

    public record Vec2(double x, double z) {}

    public record RouteLeg(String segmentId, boolean reverse, double laneOffsetFactor, double startT, double endT) {
        public double effectiveLength(SplineSegment seg) {
            return seg.lengthMeters * Math.max(0.0, endT - startT);
        }
    }

    public record RouteDef(String id, String label, List<RouteLeg> legs, double totalLengthMeters) {}

    public record PortSpec(
            String portId,
            String hubId,
            EvChargerTier chargerTier,
            BigDecimal maxPowerKw,
            BigDecimal efficiency,
            double bayX,
            double bayZ,
            double bayHeadingRad
    ) {}

    public record HubSpec(
            String hubId,
            String displayName,
            BigDecimal ratedPowerKw,
            BigDecimal flexibleLoadRatio,
            double centerX,
            double centerZ,
            String arrivalRouteId,
            String exitRouteId,
            List<Double> queueRouteProgresses,
            int maxQueueSize,
            List<PortSpec> ports
    ) {}

    public record SamplePose(double x, double z, double headingRad, String segmentId, double speedLimitMps) {}

    public static final class SplineSegment {
        public final String id;
        public final String name;
        public final double width;
        public final int lanes;
        public final double speedLimitMps;
        public final double lengthMeters;
        private final List<Vec2> points;
        private final double tension;
        private final double[] arcLengths;

        SplineSegment(String id, String name, double width, int lanes, double speedLimitMps, List<Vec2> points, double tension) {
            this.id = id;
            this.name = name;
            this.width = width;
            this.lanes = lanes;
            this.speedLimitMps = speedLimitMps;
            this.points = points;
            this.tension = tension;
            this.arcLengths = buildArcLengths();
            this.lengthMeters = arcLengths[arcLengths.length - 1];
        }

        private double[] buildArcLengths() {
            double[] cache = new double[ARC_DIVISIONS + 1];
            double sum = 0.0;
            Vec2 last = getPoint(0.0);
            cache[0] = 0.0;
            for (int p = 1; p <= ARC_DIVISIONS; p++) {
                Vec2 curr = getPoint((double) p / ARC_DIVISIONS);
                sum += Math.hypot(curr.x - last.x, curr.z - last.z);
                cache[p] = sum;
                last = curr;
            }
            return cache;
        }

        private double getUtoTmapping(double u) {
            double clamped = clamp01(u);
            double targetArcLength = clamped * lengthMeters;
            if (targetArcLength <= 0.0) {
                return 0.0;
            }
            if (targetArcLength >= lengthMeters) {
                return 1.0;
            }
            int low = 0;
            int high = arcLengths.length - 1;
            while (low <= high) {
                int i = (low + high) >>> 1;
                double val = arcLengths[i];
                if (val < targetArcLength) {
                    low = i + 1;
                } else if (val > targetArcLength) {
                    high = i - 1;
                } else {
                    high = i;
                    break;
                }
            }
            int idx = Math.max(0, Math.min(arcLengths.length - 2, high));
            double lengthBefore = arcLengths[idx];
            if (lengthBefore == targetArcLength) {
                return (double) idx / ARC_DIVISIONS;
            }
            double segLen = arcLengths[idx + 1] - lengthBefore;
            double frac = segLen > 0.0 ? (targetArcLength - lengthBefore) / segLen : 0.0;
            return (idx + frac) / ARC_DIVISIONS;
        }

        private Vec2 getPoint(double t) {
            int l = points.size();
            double p = (l - 1) * clamp01(t);
            int intPoint = (int) Math.floor(p);
            double weight = p - intPoint;
            if (weight == 0.0 && intPoint == l - 1) {
                intPoint = l - 2;
                weight = 1.0;
            }
            Vec2 p1 = points.get(intPoint);
            Vec2 p2 = points.get(intPoint + 1);
            Vec2 p0 = intPoint > 0
                    ? points.get(intPoint - 1)
                    : new Vec2(p1.x + (p1.x - p2.x), p1.z + (p1.z - p2.z));
            Vec2 p3 = intPoint + 2 < l
                    ? points.get(intPoint + 2)
                    : new Vec2(p2.x + (p2.x - p1.x), p2.z + (p2.z - p1.z));

            double x = catmullRom(p0.x, p1.x, p2.x, p3.x, weight, tension);
            double z = catmullRom(p0.z, p1.z, p2.z, p3.z, weight, tension);
            return new Vec2(x, z);
        }

        private Vec2 getPointAt(double u) {
            return getPoint(getUtoTmapping(u));
        }

        private Vec2 getTangentAt(double u) {
            double eps = 0.0005;
            double t1 = Math.max(0.0, u - eps);
            double t2 = Math.min(1.0, u + eps);
            Vec2 a = getPointAt(t1);
            Vec2 b = getPointAt(t2);
            double dx = b.x - a.x;
            double dz = b.z - a.z;
            double len = Math.hypot(dx, dz);
            if (len < 1e-9) {
                return new Vec2(0.0, -1.0);
            }
            return new Vec2(dx / len, dz / len);
        }

        private static double catmullRom(double x0, double x1, double x2, double x3, double weight, double tension) {
            double t0 = tension * (x2 - x0);
            double t1 = tension * (x3 - x1);
            double c0 = x1;
            double c1 = t0;
            double c2 = -3.0 * x1 + 3.0 * x2 - 2.0 * t0 - t1;
            double c3 = 2.0 * x1 - 2.0 * x2 + t0 + t1;
            double w2 = weight * weight;
            return c0 + c1 * weight + c2 * w2 + c3 * w2 * weight;
        }
    }

    private final Map<String, SplineSegment> segments;
    private final Map<String, RouteDef> routes;
    private final Map<String, HubSpec> hubs;
    private final int totalPorts;

    private CampusRoadGraph(
            Map<String, SplineSegment> segments,
            Map<String, RouteDef> routes,
            Map<String, HubSpec> hubs
    ) {
        this.segments = Collections.unmodifiableMap(segments);
        this.routes = Collections.unmodifiableMap(routes);
        this.hubs = Collections.unmodifiableMap(hubs);
        this.totalPorts = hubs.values().stream().mapToInt(h -> h.ports().size()).sum();
    }

    public static CampusRoadGraph loadDefault() {
        try (InputStream in = CampusRoadGraph.class.getResourceAsStream(RESOURCE_PATH)) {
            if (in == null) {
                throw new IllegalStateException("Missing classpath resource: " + RESOURCE_PATH);
            }
            return parse(in);
        } catch (IOException ex) {
            throw new IllegalStateException("Failed to load " + RESOURCE_PATH, ex);
        }
    }

    public static CampusRoadGraph parse(InputStream in) throws IOException {
        ObjectMapper mapper = new ObjectMapper();
        JsonNode root = mapper.readTree(in);
        double tension = root.path("splineTension").asDouble(0.45);

        Map<String, SplineSegment> segments = new LinkedHashMap<>();
        for (JsonNode s : root.path("segments")) {
            List<Vec2> pts = new ArrayList<>();
            for (JsonNode p : s.path("points")) {
                pts.add(new Vec2(p.get(0).asDouble(), p.get(1).asDouble()));
            }
            String id = s.get("id").asText();
            segments.put(id, new SplineSegment(
                    id,
                    s.get("name").asText(),
                    s.get("width").asDouble(),
                    s.get("lanes").asInt(),
                    s.get("speedLimitMps").asDouble(),
                    List.copyOf(pts),
                    tension
            ));
        }

        Map<String, RouteDef> routes = new LinkedHashMap<>();
        var routeFields = root.path("routes").fields();
        while (routeFields.hasNext()) {
            var entry = routeFields.next();
            JsonNode r = entry.getValue();
            List<RouteLeg> legs = new ArrayList<>();
            double totalLen = 0.0;
            for (JsonNode l : r.path("legs")) {
                String segId = l.get("segmentId").asText();
                SplineSegment seg = segments.get(segId);
                if (seg == null) {
                    throw new IllegalStateException("Route '" + entry.getKey() + "' references missing segment '" + segId + "'");
                }
                double startT = clamp01(l.path("startT").asDouble(0.0));
                double endT = clamp01(l.path("endT").asDouble(1.0));
                if (endT < startT) {
                    throw new IllegalStateException("Route '" + entry.getKey() + "' leg '" + segId + "' has endT < startT");
                }
                RouteLeg leg = new RouteLeg(segId, l.path("reverse").asBoolean(false), l.path("laneOffsetFactor").asDouble(0.0), startT, endT);
                legs.add(leg);
                totalLen += leg.effectiveLength(seg);
            }
            routes.put(entry.getKey(), new RouteDef(
                    r.get("id").asText(),
                    r.get("label").asText(),
                    List.copyOf(legs),
                    totalLen
            ));
        }

        Map<String, HubSpec> hubs = new LinkedHashMap<>();
        for (JsonNode h : root.path("evHubs")) {
            String hubId = h.get("hubId").asText();
            List<Double> queueProgresses = new ArrayList<>();
            for (JsonNode qp : h.path("queueRouteProgresses")) {
                queueProgresses.add(qp.asDouble());
            }
            List<PortSpec> ports = new ArrayList<>();
            for (JsonNode p : h.path("ports")) {
                ports.add(new PortSpec(
                        p.get("portId").asText(),
                        hubId,
                        EvChargerTier.valueOf(p.get("chargerTier").asText()),
                        BigDecimal.valueOf(p.get("maxPowerKw").asDouble()),
                        BigDecimal.valueOf(p.get("efficiency").asDouble()),
                        p.get("bayX").asDouble(),
                        p.get("bayZ").asDouble(),
                        p.get("bayHeadingRad").asDouble()
                ));
            }
            hubs.put(hubId, new HubSpec(
                    hubId,
                    h.get("displayName").asText(),
                    BigDecimal.valueOf(h.get("ratedPowerKw").asDouble()),
                    BigDecimal.valueOf(h.get("flexibleLoadRatio").asDouble()),
                    h.get("centerX").asDouble(),
                    h.get("centerZ").asDouble(),
                    h.get("arrivalRouteId").asText(),
                    h.get("exitRouteId").asText(),
                    List.copyOf(queueProgresses),
                    h.get("maxQueueSize").asInt(4),
                    List.copyOf(ports)
            ));
        }

        return new CampusRoadGraph(segments, routes, hubs);
    }

    public Map<String, SplineSegment> segments() {
        return segments;
    }

    public Map<String, RouteDef> routes() {
        return routes;
    }

    public Map<String, HubSpec> hubs() {
        return hubs;
    }

    public int totalPorts() {
        return totalPorts;
    }

    public RouteDef requireRoute(String routeId) {
        RouteDef route = routes.get(routeId);
        if (route == null) {
            throw new IllegalArgumentException("Unknown EV route: '" + routeId + "'");
        }
        return route;
    }

    public HubSpec requireHub(String hubId) {
        HubSpec hub = hubs.get(hubId);
        if (hub == null) {
            throw new IllegalArgumentException("Unknown EV hub: '" + hubId + "'");
        }
        return hub;
    }

    /**
     * Sample exact position, heading, and speed limit along a named EV route with smooth
     * sub-1.5m intersection join blending so vehicles never teleport between joined splines.
     */
    public SamplePose sampleRoute(String routeId, double progress) {
        RouteDef route = requireRoute(routeId);
        double p = clamp01(progress);
        double targetDist = p * route.totalLengthMeters();

        double cursor = 0.0;
        List<RouteLeg> legs = route.legs();
        for (int i = 0; i < legs.size(); i++) {
            RouteLeg leg = legs.get(i);
            SplineSegment seg = segments.get(leg.segmentId());
            double legLen = leg.effectiveLength(seg);
            boolean isLast = i == legs.size() - 1;
            if (targetDist <= cursor + legLen || isLast) {
                double distInLeg = Math.max(0.0, Math.min(legLen, targetDist - cursor));
                double frac = legLen > 1e-6 ? distInLeg / legLen : 0.0;
                SamplePose base = sampleLeg(seg, leg, frac);

                // Smoothly blend small join offsets (e.g., spur_ev_hub_a / T-junction lane offsets)
                double blendDist = Math.min(3.0, legLen * 0.25);
                if (i > 0 && distInLeg < blendDist) {
                    RouteLeg prevLeg = legs.get(i - 1);
                    SplineSegment prevSeg = segments.get(prevLeg.segmentId());
                    SamplePose prevEnd = sampleLeg(prevSeg, prevLeg, 1.0);
                    double gap = Math.hypot(base.x - prevEnd.x, base.z - prevEnd.z);
                    if (gap > 0.02 && gap <= 4.0) {
                        double t = distInLeg / blendDist;
                        double smooth = t * t * (3.0 - 2.0 * t);
                        double bx = prevEnd.x + (base.x - prevEnd.x) * smooth;
                        double bz = prevEnd.z + (base.z - prevEnd.z) * smooth;
                        double bh = lerpAngle(prevEnd.headingRad, base.headingRad, smooth);
                        return new SamplePose(bx, bz, bh, base.segmentId, base.speedLimitMps);
                    }
                }
                return base;
            }
            cursor += legLen;
        }
        throw new IllegalStateException("Empty route: " + routeId);
    }

    private static SamplePose sampleLeg(SplineSegment seg, RouteLeg leg, double fracInLeg) {
        double localT = leg.startT() + clamp01(fracInLeg) * (leg.endT() - leg.startT());
        double u = leg.reverse() ? 1.0 - clamp01(localT) : clamp01(localT);
        Vec2 pt = seg.getPointAt(u);
        Vec2 rawTan = seg.getTangentAt(u);
        double tx = leg.reverse() ? -rawTan.x : rawTan.x;
        double tz = leg.reverse() ? -rawTan.z : rawTan.z;
        double nx = -tz;
        double nz = tx;
        double offset = leg.laneOffsetFactor() * seg.width;
        return new SamplePose(
                pt.x + nx * offset,
                pt.z + nz * offset,
                Math.atan2(tx, tz),
                seg.id,
                seg.speedLimitMps
        );
    }

    public static double lerpAngle(double fromRad, double toRad, double t) {
        double delta = wrapAngle(toRad - fromRad);
        return wrapAngle(fromRad + delta * clamp01(t));
    }

    public static double wrapAngle(double rad) {
        double r = (rad + Math.PI) % (2.0 * Math.PI);
        if (r < 0.0) {
            r += 2.0 * Math.PI;
        }
        return r - Math.PI;
    }

    private static double clamp01(double v) {
        return Math.max(0.0, Math.min(1.0, v));
    }
}
