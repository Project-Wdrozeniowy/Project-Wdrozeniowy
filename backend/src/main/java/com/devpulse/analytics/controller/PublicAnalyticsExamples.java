package com.devpulse.analytics.controller;

/** OpenAPI response examples of the public activity and comparison. */
final class PublicAnalyticsExamples {

    /**
     * The activity of a category; openings are collected since the fourth day,
     * and the last day counts up to generatedAt.
     */
    static final String ACTIVITY_PARTIAL_TODAY = """
            {"period":"7d",
             "categoryId":3,
             "uncategorized":false,
             "openingsCollectedFrom":"2026-11-23T10:15:00Z",
             "windowStart":"2026-11-20T00:00:00Z",
             "windowEnd":"2026-11-27T00:00:00Z",
             "generatedAt":"2026-11-26T14:30:00.000Z",
             "totalPosts":5,
             "totalComments":9,
             "totalOpenings":13,
             "days":[
               {"date":"2026-11-20","posts":1,"comments":2,"openingsMeasured":false,"openings":null},
               {"date":"2026-11-21","posts":0,"comments":1,"openingsMeasured":false,"openings":null},
               {"date":"2026-11-22","posts":2,"comments":0,"openingsMeasured":false,"openings":null},
               {"date":"2026-11-23","posts":0,"comments":3,"openingsMeasured":true,"openings":4},
               {"date":"2026-11-24","posts":1,"comments":0,"openingsMeasured":true,"openings":0},
               {"date":"2026-11-25","posts":0,"comments":2,"openingsMeasured":true,"openings":6},
               {"date":"2026-11-26","posts":1,"comments":1,"openingsMeasured":true,"openings":3}]}
            """;

    /**
     * The same category after its post of 2026-11-22, opened once on
     * 2026-11-25, was hidden or moved.
     */
    static final String ACTIVITY_AFTER_HIDING = """
            {"period":"7d",
             "categoryId":3,
             "uncategorized":false,
             "openingsCollectedFrom":"2026-11-23T10:15:00Z",
             "windowStart":"2026-11-20T00:00:00Z",
             "windowEnd":"2026-11-27T00:00:00Z",
             "generatedAt":"2026-11-26T14:30:00.000Z",
             "totalPosts":4,
             "totalComments":9,
             "totalOpenings":12,
             "days":[
               {"date":"2026-11-20","posts":1,"comments":2,"openingsMeasured":false,"openings":null},
               {"date":"2026-11-21","posts":0,"comments":1,"openingsMeasured":false,"openings":null},
               {"date":"2026-11-22","posts":1,"comments":0,"openingsMeasured":false,"openings":null},
               {"date":"2026-11-23","posts":0,"comments":3,"openingsMeasured":true,"openings":4},
               {"date":"2026-11-24","posts":1,"comments":0,"openingsMeasured":true,"openings":0},
               {"date":"2026-11-25","posts":0,"comments":2,"openingsMeasured":true,"openings":5},
               {"date":"2026-11-26","posts":1,"comments":1,"openingsMeasured":true,"openings":3}]}
            """;

    /** A category without public posts: measured zeros. */
    static final String ACTIVITY_EMPTY_CATEGORY = """
            {"period":"7d",
             "categoryId":7,
             "uncategorized":false,
             "openingsCollectedFrom":"2026-10-01T10:15:00Z",
             "windowStart":"2026-11-20T00:00:00Z",
             "windowEnd":"2026-11-27T00:00:00Z",
             "generatedAt":"2026-11-26T14:30:00.000Z",
             "totalPosts":0,
             "totalComments":0,
             "totalOpenings":0,
             "days":[
               {"date":"2026-11-20","posts":0,"comments":0,"openingsMeasured":true,"openings":0},
               {"date":"2026-11-21","posts":0,"comments":0,"openingsMeasured":true,"openings":0},
               {"date":"2026-11-22","posts":0,"comments":0,"openingsMeasured":true,"openings":0},
               {"date":"2026-11-23","posts":0,"comments":0,"openingsMeasured":true,"openings":0},
               {"date":"2026-11-24","posts":0,"comments":0,"openingsMeasured":true,"openings":0},
               {"date":"2026-11-25","posts":0,"comments":0,"openingsMeasured":true,"openings":0},
               {"date":"2026-11-26","posts":0,"comments":0,"openingsMeasured":true,"openings":0}]}
            """;

    /** Openings collected during both windows. */
    static final String COMPARISON_MEASURED = """
            {"period":"7d",
             "categoryId":3,
             "uncategorized":false,
             "openingsCollectedFrom":"2026-10-01T10:15:00Z",
             "generatedAt":"2026-11-26T14:30:00.000Z",
             "current":{"start":"2026-11-20T00:00:00Z","end":"2026-11-26T14:30:00.000Z","posts":5,"comments":9,"openingsCoverage":"FULL","openings":24},
             "previous":{"start":"2026-11-13T09:30:00.000Z","end":"2026-11-20T00:00:00Z","posts":4,"comments":10,"openingsCoverage":"FULL","openings":20},
             "posts":{"current":5,"previous":4,"change":1,"changePercent":25.0},
             "comments":{"current":9,"previous":10,"change":-1,"changePercent":-10.0},
             "openings":{"comparable":true,"current":24,"previous":20,"change":4,"changePercent":20.0}}
            """;

    /** A measured previous window without records: changes without percentages. */
    static final String COMPARISON_ZERO_BASELINE = """
            {"period":"7d",
             "categoryId":3,
             "uncategorized":false,
             "openingsCollectedFrom":"2026-10-01T10:15:00Z",
             "generatedAt":"2026-11-26T14:30:00.000Z",
             "current":{"start":"2026-11-20T00:00:00Z","end":"2026-11-26T14:30:00.000Z","posts":5,"comments":9,"openingsCoverage":"FULL","openings":13},
             "previous":{"start":"2026-11-13T09:30:00.000Z","end":"2026-11-20T00:00:00Z","posts":0,"comments":0,"openingsCoverage":"FULL","openings":0},
             "posts":{"current":5,"previous":0,"change":5,"changePercent":null},
             "comments":{"current":9,"previous":0,"change":9,"changePercent":null},
             "openings":{"comparable":true,"current":13,"previous":0,"change":13,"changePercent":null}}
            """;

    /** Openings collected since the fourth day of the current window: not compared. */
    static final String COMPARISON_NOT_COLLECTED = """
            {"period":"7d",
             "categoryId":3,
             "uncategorized":false,
             "openingsCollectedFrom":"2026-11-23T10:15:00Z",
             "generatedAt":"2026-11-26T14:30:00.000Z",
             "current":{"start":"2026-11-20T00:00:00Z","end":"2026-11-26T14:30:00.000Z","posts":5,"comments":9,"openingsCoverage":"PARTIAL","openings":13},
             "previous":{"start":"2026-11-13T09:30:00.000Z","end":"2026-11-20T00:00:00Z","posts":4,"comments":10,"openingsCoverage":"NONE","openings":null},
             "posts":{"current":5,"previous":4,"change":1,"changePercent":25.0},
             "comments":{"current":9,"previous":10,"change":-1,"changePercent":-10.0},
             "openings":{"comparable":false,"current":13,"previous":null,"change":null,"changePercent":null}}
            """;

    private PublicAnalyticsExamples() {
    }
}
